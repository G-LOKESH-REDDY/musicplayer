/**
 * Real Music Library & Playlist Store (Zero dummy data).
 * Populates tracks from real laptop audio files and organizes playlists
 * dynamically by album, folder, and user-created collections with song-based covers.
 */

const STORAGE_KEY = 'aura_real_library_v2';

export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Clean purple-tinted SVG cover fallback when an audio file has no embedded ID3 picture.
 */
export function buildFallbackCover(title = 'Music') {
  const clean = (title || 'M').trim();
  const letter = (clean[0] || 'M').toUpperCase();
  const hueShift = clean.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 45;
  const c1 = `hsl(${268 + hueShift}, 72%, 44%)`;
  const c2 = `hsl(${248 + hueShift}, 60%, 16%)`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="300" height="300" fill="url(#g)"/>
    <circle cx="225" cy="70" r="88" fill="#e879f9" opacity="0.18"/>
    <circle cx="75" cy="230" r="70" fill="#8b5cf6" opacity="0.22"/>
    <text x="150" y="176" text-anchor="middle" fill="#ffffff" opacity="0.92" font-family="Inter, sans-serif" font-size="108" font-weight="700">${letter}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Derives a playlist's cover artwork directly from the songs inside that playlist.
 * Shows a 2x2 song-cover mosaic when 4+ distinct embedded covers exist, or the lead song cover.
 */
export function getPlaylistCovers(playlist, tracksMap) {
  const embeddedCovers = [];
  const allCovers = [];

  for (const tid of playlist.trackIds) {
    const t = tracksMap.get(tid);
    if (!t || !t.cover) continue;
    if (!allCovers.includes(t.cover)) allCovers.push(t.cover);
    if (t.hasEmbeddedCover && !embeddedCovers.includes(t.cover)) {
      embeddedCovers.push(t.cover);
    }
  }

  const pool = embeddedCovers.length > 0 ? embeddedCovers : allCovers;
  if (pool.length === 0) {
    return { mode: 'single', images: [buildFallbackCover(playlist.name)] };
  }
  if (pool.length >= 4) {
    return { mode: 'mosaic', images: pool.slice(0, 4) };
  }
  return { mode: 'single', images: [pool[0]] };
}

function stableIdForPath(key) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `trk-${(hash >>> 0).toString(36)}`;
}

export class LibraryStore {
  constructor() {
    this.tracks = [];
    this.customPlaylists = [];
    this.autoPlaylists = [];
    this.recentIds = [];
    this.likedIds = new Set();
    this.scannedDirs = [];
    this.loadSavedState();
  }

  get tracksMap() {
    return new Map(this.tracks.map((t) => [t.id, t]));
  }

  get playlists() {
    return [...this.autoPlaylists, ...this.customPlaylists];
  }

  loadSavedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);

      if (Array.isArray(saved.likedIds)) {
        this.likedIds = new Set(saved.likedIds);
      }
      if (Array.isArray(saved.recentIds)) {
        this.recentIds = saved.recentIds;
      }
      if (Array.isArray(saved.customPlaylists)) {
        this.customPlaylists = saved.customPlaylists;
      }
    } catch (e) {
      console.warn('Could not restore saved library state:', e);
    }
  }

  saveState() {
    try {
      const likedIds = Array.from(this.likedIds);
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          likedIds,
          recentIds: this.recentIds.slice(0, 40),
          customPlaylists: this.customPlaylists,
        })
      );
    } catch (e) {
      console.warn('Could not save library state:', e);
    }
  }

  rebuildAutoPlaylists() {
    if (this.tracks.length === 0) {
      this.autoPlaylists = [];
      return;
    }

    const generated = [];

    // 1. All Laptop Songs playlist
    generated.push({
      id: 'auto-all-songs',
      name: 'All Songs',
      subtitle: 'Your Laptop Library',
      trackIds: this.tracks.map((t) => t.id),
      isAuto: true,
    });

    // 2. Group by folder name (e.g. Downloads, Music)
    const byFolder = new Map();
    for (const t of this.tracks) {
      const folder = t.folderName || 'Local Files';
      if (!byFolder.has(folder)) byFolder.set(folder, []);
      byFolder.get(folder).push(t.id);
    }
    for (const [folder, ids] of byFolder.entries()) {
      generated.push({
        id: `auto-folder-${folder.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name: folder,
        subtitle: 'Folder',
        trackIds: ids,
        isAuto: true,
      });
    }

    // 3. Group by real album tags (when 2+ songs share a real album)
    const byAlbum = new Map();
    for (const t of this.tracks) {
      const album = (t.album || '').trim();
      if (!album || album === 'Local Library' || album === 'Imported') continue;
      if (!byAlbum.has(album)) byAlbum.set(album, []);
      byAlbum.get(album).push(t.id);
    }
    for (const [album, ids] of byAlbum.entries()) {
      if (ids.length >= 2) {
        generated.push({
          id: `auto-album-${album.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: album,
          subtitle: 'Album',
          trackIds: ids,
          isAuto: true,
        });
      }
    }

    this.autoPlaylists = generated;
  }

  ingestLocalTracks(items, { replaceExisting = false, targetPlaylistId = null } = {}) {
    if (replaceExisting) {
      this.tracks = [];
    }

    const added = [];
    for (const item of items) {
      const key = item.filePath || `${item.title}-${item.artist}-${item.durationSecs || 0}`;
      const id = item.id || stableIdForPath(key);

      const existing = this.tracks.find((t) => t.id === id || (item.filePath && t.filePath === item.filePath));
      if (existing) {
        if (item.lyrics && !existing.lyrics) existing.lyrics = item.lyrics;
        if (targetPlaylistId) this.addTrackToPlaylist(targetPlaylistId, existing.id);
        added.push(existing);
        continue;
      }

      const hasEmbeddedCover = Boolean(item.coverDataUrl || item.hasEmbeddedCover);
      const track = {
        id,
        title: item.title || 'Unknown Track',
        artist: item.artist || 'Unknown Artist',
        album: item.album || 'Local Library',
        folderName: item.folderName || 'Local Music',
        durationSecs: item.durationSecs || 0,
        cover: item.coverDataUrl || item.cover || buildFallbackCover(item.title),
        hasEmbeddedCover,
        lyrics: item.lyrics || null,
        filePath: item.filePath || null,
        streamUrl: item.streamUrl || null,
        objectUrl: item.objectUrl || null,
        liked: this.likedIds.has(id),
      };

      this.tracks.push(track);
      added.push(track);
      if (targetPlaylistId) {
        this.addTrackToPlaylist(targetPlaylistId, track.id);
      }
    }

    // Keep recentIds valid against loaded tracks
    const validIds = new Set(this.tracks.map((t) => t.id));
    this.recentIds = this.recentIds.filter((id) => validIds.has(id));
    if (this.recentIds.length === 0 && this.tracks.length > 0) {
      this.recentIds = this.tracks.slice(0, 8).map((t) => t.id);
    }

    this.rebuildAutoPlaylists();
    this.saveState();
    return added;
  }

  getTrack(id) {
    return this.tracks.find((t) => t.id === id) || null;
  }

  getRecentTracks() {
    const map = this.tracksMap;
    const played = this.recentIds.map((id) => map.get(id)).filter(Boolean);
    if (played.length > 0) return played;
    return this.tracks.slice(0, 8);
  }

  recordPlayed(trackId) {
    this.recentIds = [trackId, ...this.recentIds.filter((id) => id !== trackId)];
    this.saveState();
  }

  toggleLike(trackId) {
    const t = this.getTrack(trackId);
    if (!t) return false;
    t.liked = !t.liked;
    if (t.liked) this.likedIds.add(t.id);
    else this.likedIds.delete(t.id);
    this.saveState();
    return t.liked;
  }

  getPlaylistSongCountText(playlist) {
    const map = this.tracksMap;
    const count = playlist.trackIds.filter((id) => map.has(id)).length;
    return `${count} ${count === 1 ? 'song' : 'songs'}`;
  }

  createPlaylist(name, initialTrackIds = []) {
    const clean = name.trim();
    if (!clean) return null;
    const pl = {
      id: `custom-${Date.now()}`,
      name: clean,
      subtitle: 'Custom Playlist',
      trackIds: initialTrackIds.filter((id) => this.tracksMap.has(id)),
      isAuto: false,
    };
    this.customPlaylists.push(pl);
    this.saveState();
    return pl;
  }

  addTrackToPlaylist(playlistId, trackId) {
    const pl = this.customPlaylists.find((p) => p.id === playlistId);
    if (!pl) return;
    if (!pl.trackIds.includes(trackId)) {
      pl.trackIds.push(trackId);
      this.saveState();
    }
  }
}
