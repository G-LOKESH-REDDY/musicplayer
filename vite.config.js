import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { defineConfig } from 'vite';

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac', '.opus']);
const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
};

const metadataCache = new Map();

function collectAudioFiles(dir, maxDepth = 3, depth = 0, out = []) {
  if (depth > maxDepth || !fs.existsSync(dir)) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) out.push(full);
    } else if (ent.isDirectory() && !ent.name.startsWith('.')) {
      collectAudioFiles(full, maxDepth, depth + 1, out);
    }
  }
  return out;
}

async function readTrackMetadata(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return null;
  }

  const cached = metadataCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.data;
  }

  const fallbackTitle = path.basename(filePath, path.extname(filePath));
  const folderName = path.basename(path.dirname(filePath)) || 'Local Music';
  let title = fallbackTitle;
  let artist = 'Unknown Artist';
  let album = 'Local Library';
  let durationSecs = 0;
  let coverDataUrl = null;
  let lyrics = null;

  try {
    const meta = await parseFile(filePath, { duration: true, skipCovers: false });
    if (meta.common.title?.trim()) title = meta.common.title.trim();
    if (meta.common.artist?.trim()) artist = meta.common.artist.trim();
    if (meta.common.album?.trim()) album = meta.common.album.trim();
    if (meta.format.duration) durationSecs = Math.round(meta.format.duration);

    if (Array.isArray(meta.common.lyrics) && meta.common.lyrics.length > 0) {
      const extracted = meta.common.lyrics
        .map((entry) => {
          if (typeof entry === 'string') return entry;
          if (entry && typeof entry.text === 'string' && entry.text.trim()) return entry.text;
          if (entry && Array.isArray(entry.syncText)) {
            return entry.syncText.map((s) => s?.text || '').filter(Boolean).join('\n');
          }
          return '';
        })
        .filter((s) => s.trim())
        .join('\n\n')
        .trim();
      if (extracted) lyrics = extracted;
    }

    const pic = meta.common.picture?.[0];
    if (pic?.data) {
      const mime = pic.format || 'image/jpeg';
      coverDataUrl = `data:${mime};base64,${Buffer.from(pic.data).toString('base64')}`;
    }
  } catch {
    // Fallback cleanly to filename metadata
  }

  if (!lyrics) {
    try {
      const lrcPath = filePath.replace(/\.[^.]+$/, '.lrc');
      if (fs.existsSync(lrcPath)) {
        const rawLrc = fs.readFileSync(lrcPath, 'utf8').trim();
        if (rawLrc) lyrics = rawLrc;
      }
    } catch {
      // ignore missing/unreadable sidecar .lrc
    }
  }

  const data = {
    filePath,
    title,
    artist,
    album,
    folderName,
    durationSecs,
    coverDataUrl,
    hasEmbeddedCover: Boolean(coverDataUrl),
    lyrics,
  };

  metadataCache.set(filePath, { mtimeMs: stat.mtimeMs, data });
  return data;
}

function getDefaultScanDirs() {
  const home = os.homedir();
  const candidates = [
    path.join(home, 'Music'),
    path.join(home, 'Downloads'),
    'D:\\Music',
  ];
  return candidates.filter((d) => fs.existsSync(d));
}

function localMusicBridgePlugin() {
  return {
    name: 'local-music-bridge',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = new URL(req.url || '/', 'http://localhost');

        if (reqUrl.pathname === '/api/local-music') {
          try {
            const customDir = reqUrl.searchParams.get('dir');
            const dirs = customDir && fs.existsSync(customDir) ? [customDir] : getDefaultScanDirs();
            const fileSet = new Set();
            for (const dir of dirs) {
              for (const f of collectAudioFiles(dir, 3)) {
                fileSet.add(f);
              }
            }

            const files = Array.from(fileSet).slice(0, 200);
            const tracks = (await Promise.all(files.map(readTrackMetadata))).filter(Boolean);

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ scannedDirs: dirs, tracks }));
          } catch (err) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: err?.message || 'Scan failed', scannedDirs: [], tracks: [] }));
          }
          return;
        }

        if (reqUrl.pathname === '/api/stream') {
          const filePath = reqUrl.searchParams.get('path');
          if (!filePath || !fs.existsSync(filePath)) {
            res.statusCode = 404;
            res.end('Audio file not found');
            return;
          }

          const ext = path.extname(filePath).toLowerCase();
          if (!AUDIO_EXTS.has(ext)) {
            res.statusCode = 403;
            res.end('Unsupported audio file');
            return;
          }

          const stat = fs.statSync(filePath);
          const total = stat.size;
          const mime = MIME_BY_EXT[ext] || 'audio/mpeg';
          const range = req.headers.range;
          res.setHeader('Access-Control-Allow-Origin', '*');

          if (range) {
            const match = range.match(/bytes=(\d+)-(\d*)/);
            const start = match ? parseInt(match[1], 10) : 0;
            const end = match && match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Content-Length', String(end - start + 1));
            res.setHeader('Content-Type', mime);
            fs.createReadStream(filePath, { start, end }).pipe(res);
          } else {
            res.statusCode = 200;
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Content-Length', String(total));
            res.setHeader('Content-Type', mime);
            fs.createReadStream(filePath).pipe(res);
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  root: 'src',
  clearScreen: false,
  plugins: [localMusicBridgePlugin()],
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
