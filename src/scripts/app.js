import { AudioEngine, EQ_PRESETS, DEFAULT_SFX } from './audioEngine.js';
import {
  LibraryStore,
  formatDuration,
  getPlaylistCovers,
  buildFallbackCover,
} from './library.js';

const library = new LibraryStore();
const engine = new AudioEngine();

let currentView = 'home';
let selectedPlaylistId = null;
let queueIds = [];
let currentTrackId = null;
let isShuffle = false;
let repeatMode = 'off'; // 'off' | 'all' | 'one'
let isSeeking = false;
let hasInitializedAudio = false;
let isScanningLibrary = true;

// DOM refs
const elPlaylistsGrid = document.getElementById('playlists-grid');
const elRecentList = document.getElementById('recent-list');
const elSearchInput = document.getElementById('search-input');
const elSearchResults = document.getElementById('search-results');
const elLibraryContent = document.getElementById('library-content');
const elFavoritesList = document.getElementById('favorites-list');
const elFavoritesCount = document.getElementById('favorites-count');

const elNpCover = document.getElementById('np-cover');
const elNpTitle = document.getElementById('np-title');
const elNpArtist = document.getElementById('np-artist');
const elNpLike = document.getElementById('btn-np-like');
const elNpMore = document.getElementById('btn-np-more');
const elProgressSlider = document.getElementById('progress-slider');
const elTimeCurrent = document.getElementById('time-current');
const elTimeTotal = document.getElementById('time-total');
const elPlayPauseBtn = document.getElementById('btn-play-pause');
const elShuffleBtn = document.getElementById('btn-shuffle');
const elPrevBtn = document.getElementById('btn-prev');
const elNextBtn = document.getElementById('btn-next');
const elRepeatBtn = document.getElementById('btn-repeat');
const elMuteBtn = document.getElementById('btn-mute');
const elVolumeSlider = document.getElementById('volume-slider');
const elVolumePct = document.getElementById('volume-pct');

const elAppWindow = document.getElementById('app-window');
const elNowPlayingPanel = document.querySelector('.now-playing-panel');
const elShowMode = document.getElementById('show-mode');
const elShowVinyl = document.getElementById('show-vinyl');
const elShowCover = document.getElementById('show-cover');
const elShowTitle = document.getElementById('show-title');
const elShowArtist = document.getElementById('show-artist');
const elShowProgressSlider = document.getElementById('show-progress-slider');
const elShowTimeCurrent = document.getElementById('show-time-current');
const elShowTimeTotal = document.getElementById('show-time-total');
const elShowShuffleBtn = document.getElementById('show-shuffle');
const elShowPrevBtn = document.getElementById('show-prev');
const elShowPlayPauseBtn = document.getElementById('show-play-pause');
const elShowNextBtn = document.getElementById('show-next');
const elShowRepeatBtn = document.getElementById('show-repeat');
const elShowMuteBtn = document.getElementById('show-mute');
const elShowVolumeSlider = document.getElementById('show-volume-slider');
const elShowLyricsBtn = document.getElementById('btn-show-lyrics');
const elShowLyricsPanel = document.getElementById('show-lyrics-panel');
const elShowLyricsBody = document.getElementById('show-lyrics-body');

const elAddBtn = document.getElementById('btn-add-menu');
const elAddPopover = document.getElementById('add-popover');
const elBrowserFileInput = document.getElementById('browser-file-input');

const elModalBackdrop = document.getElementById('modal-backdrop');
const elModalTitle = document.getElementById('modal-title');
const elModalBody = document.getElementById('modal-body');
const elModalCancel = document.getElementById('modal-cancel');
const elModalConfirm = document.getElementById('modal-confirm');

const elGlassOpacitySlider = document.getElementById('setting-glass-opacity');
const elGlassOpacityVal = document.getElementById('val-glass-opacity');
const elGlassBlurSlider = document.getElementById('setting-glass-blur');
const elGlassBlurVal = document.getElementById('val-glass-blur');
const elResetAppearanceBtn = document.getElementById('btn-reset-appearance');

const APPEARANCE_KEY = 'aura_appearance_v1';
const AUDIO_PREFS_KEY = 'aura_audio_prefs_v1';
const SFX_PREFS_KEY = 'aura_sfx_prefs_v1';
const DEFAULT_APPEARANCE = { opacityPct: 8, blurPx: 32 };

let lastNonSettingsView = 'home';
let eqGains = [...EQ_PRESETS['bass-boost']];
let activeEqPreset = 'bass-boost';
let autoPlayNext = true;

const elCloseSettingsBtn = document.getElementById('btn-close-settings');
const elMusicPathInput = document.getElementById('setting-music-path');
const elPickMusicDirBtn = document.getElementById('btn-pick-music-dir');
const elToggleSoundDsp = document.getElementById('toggle-sound-dsp');
const elOutputDeviceSelect = document.getElementById('setting-output-device');
const elAudioQualitySelect = document.getElementById('setting-audio-quality');
const elEqAreaPath = document.getElementById('eq-area-path');
const elEqLinePath = document.getElementById('eq-line-path');
const elEqNodesWrap = document.getElementById('eq-nodes');
const elBalanceSlider = document.getElementById('setting-balance');
const elToggleNormalize = document.getElementById('toggle-normalize');
const elToggleAutoplayNext = document.getElementById('toggle-autoplay-next');
const elPlaybackSpeedSelect = document.getElementById('setting-playback-speed');

// Sound Effects Mini Window Refs
const elEqOtherBtn = document.getElementById('btn-eq-other');
const elSfxBackdrop = document.getElementById('sfx-backdrop');
const elSfxCloseX = document.getElementById('btn-sfx-close-x');
const elSfxCloseBtn = document.getElementById('btn-sfx-close');
const elSfxResetBtn = document.getElementById('btn-sfx-reset');
const elSfxEcho = document.getElementById('sfx-echo');
const elSfxReverb = document.getElementById('sfx-reverb');
const elSfxFlanger = document.getElementById('sfx-flanger');
const elSfxChorus = document.getElementById('sfx-chorus');
const elSfxBass = document.getElementById('sfx-bass');
const elSfxStereo = document.getElementById('sfx-stereo');
const elSfxSpeed = document.getElementById('sfx-speed');
const elSfxTempo = document.getElementById('sfx-tempo');
const elSfxPitch = document.getElementById('sfx-pitch');
const elSfxBalance = document.getElementById('sfx-balance');
const elSfxVoiceRemover = document.getElementById('sfx-voice-remover');
const elSfxFadePause = document.getElementById('sfx-fade-pause');
const elSfxFadeSeek = document.getElementById('sfx-fade-seek');

// ── Tauri Window Controls ─────────────────────────────────────────────────────
async function initWindowControls() {
  const btnMin = document.getElementById('btn-min');
  const btnMax = document.getElementById('btn-max');
  const btnClose = document.getElementById('btn-close');

  let appWin = null;
  if (window.__TAURI_INTERNALS__) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      appWin = getCurrentWindow();
    } catch (e) {
      console.warn('Tauri window API unavailable:', e);
    }
  } else {
    document.body.classList.add('browser-preview');
  }

  btnMin.addEventListener('click', () => appWin?.minimize());
  btnMax.addEventListener('click', () => appWin?.toggleMaximize());
  btnClose.addEventListener('click', () => appWin?.close());
}

// ── Slider Gradient Helper ────────────────────────────────────────────────────
function paintSlider(slider) {
  const min = parseFloat(slider.min) || 0;
  const max = parseFloat(slider.max) || 100;
  const val = parseFloat(slider.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  slider.style.background = `linear-gradient(90deg, #7c3aed 0%, #c026d3 ${pct}%, rgba(255, 255, 255, 0.16) ${pct}%)`;
}

// ── SVG Icons ─────────────────────────────────────────────────────────────────
function pauseSvg() {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6.5" y="5" width="4" height="14" rx="1.4" />
    <rect x="13.5" y="5" width="4" height="14" rx="1.4" />
  </svg>`;
}

function playSvg() {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style="margin-left:2px;">
    <path d="M8 5.14v14l11-7-11-7z" />
  </svg>`;
}

function volumeSvg(muted, volPct) {
  if (muted || volPct === 0) {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="23" y1="9" x2="17" y2="15" />
      <line x1="17" y1="9" x2="23" y2="15" />
    </svg>`;
  }
  return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    ${volPct > 45 ? '<path d="M19.07 4.93a10 10 0 0 1 0 14.14" />' : ''}
  </svg>`;
}

// ── Rendering ─────────────────────────────────────────────────────────────────
function renderPlaylistCard(playlist, tracksMap) {
  const coverModel = getPlaylistCovers(playlist, tracksMap);
  const countText = library.getPlaylistSongCountText(playlist);

  const card = document.createElement('div');
  card.className = 'playlist-card';
  card.dataset.playlistId = playlist.id;

  const mediaHtml =
    coverModel.mode === 'mosaic'
      ? `<div class="playlist-mosaic">${coverModel.images.map((src) => `<img src="${src}" alt="" />`).join('')}</div>`
      : `<img src="${coverModel.images[0]}" alt="${playlist.name}" />`;

  card.innerHTML = `
    ${mediaHtml}
    <div class="playlist-overlay">
      <div class="playlist-info">
        <h3>${escapeHtml(playlist.name)}</h3>
        <p>${escapeHtml(countText)}</p>
      </div>
      <button class="playlist-play-btn" title="Play ${escapeHtml(playlist.name)}" aria-label="Play ${escapeHtml(playlist.name)}">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="margin-left:1.5px;">
          <path d="M7 4.5v15l13-7.5-13-7.5z" />
        </svg>
      </button>
    </div>
  `;

  card.querySelector('.playlist-play-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    playPlaylist(playlist.id);
  });

  card.addEventListener('click', () => {
    selectedPlaylistId = playlist.id;
    switchView('library');
  });

  return card;
}

function renderSongRow(track) {
  const row = document.createElement('div');
  row.className = `song-row ${track.id === currentTrackId ? 'active' : ''}`;
  row.dataset.trackId = track.id;

  row.innerHTML = `
    <img class="song-thumb" src="${track.cover}" alt="${escapeHtml(track.title)}" />
    <div class="song-info">
      <div class="song-title">${escapeHtml(track.title)}</div>
      <div class="song-artist">${escapeHtml(track.artist)}</div>
    </div>
    <span class="song-duration">${formatDuration(track.durationSecs)}</span>
    <button class="song-more-btn" title="Options" aria-label="Song options">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="5" cy="12" r="1.7" />
        <circle cx="12" cy="12" r="1.7" />
        <circle cx="19" cy="12" r="1.7" />
      </svg>
    </button>
  `;

  row.addEventListener('click', () => {
    playTrackById(track.id);
  });

  row.querySelector('.song-more-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    openAddToPlaylistModal(track);
  });

  return row;
}

function renderHome() {
  const map = library.tracksMap;

  // Render top 4 real playlists on Home
  elPlaylistsGrid.innerHTML = '';
  if (library.playlists.length === 0) {
    elPlaylistsGrid.innerHTML = isScanningLibrary
      ? `<div class="empty-state" style="grid-column:1/-1;">Scanning your laptop for audio files...</div>`
      : `<div class="empty-state" style="grid-column:1/-1;">No playlists yet. Click <strong>+</strong> to import songs or scan a folder.</div>`;
  } else {
    library.playlists.slice(0, 4).forEach((pl) => {
      elPlaylistsGrid.appendChild(renderPlaylistCard(pl, map));
    });
  }

  // Render Recently Played / Laptop Songs list
  elRecentList.innerHTML = '';
  const recent = library.getRecentTracks();
  if (recent.length === 0) {
    elRecentList.innerHTML = isScanningLibrary
      ? `<div class="empty-state">Checking Music &amp; Downloads folders...</div>`
      : `<div class="empty-state">No songs found on this laptop yet. Use <strong>+ → Import Audio Files</strong> or <strong>Scan Music Folder</strong>.</div>`;
  } else {
    recent.forEach((track) => {
      elRecentList.appendChild(renderSongRow(track));
    });
  }
}

function renderSearch() {
  const q = (elSearchInput.value || '').trim().toLowerCase();
  const matches = library.tracks.filter(
    (t) =>
      !q ||
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.album.toLowerCase().includes(q)
  );
  elSearchResults.innerHTML = '';
  if (matches.length === 0) {
    elSearchResults.innerHTML = `<div class="empty-state">No tracks matching "${escapeHtml(q)}".</div>`;
    return;
  }
  matches.forEach((t) => elSearchResults.appendChild(renderSongRow(t)));
}

function renderLibrary() {
  const map = library.tracksMap;
  elLibraryContent.innerHTML = '';

  if (selectedPlaylistId) {
    const pl = library.playlists.find((p) => p.id === selectedPlaylistId);
    if (pl) {
      const covers = getPlaylistCovers(pl, map);
      const tracks = pl.trackIds.map((id) => map.get(id)).filter(Boolean);

      const banner = document.createElement('div');
      banner.className = 'playlist-detail-banner';
      banner.innerHTML = `
        <img class="playlist-detail-cover" src="${covers.images[0]}" alt="${escapeHtml(pl.name)}" />
        <div class="playlist-detail-meta">
          <h2>${escapeHtml(pl.name)}</h2>
          <p>${tracks.length} playable ${tracks.length === 1 ? 'track' : 'tracks'} · Song-based artwork</p>
          <div class="playlist-detail-actions">
            <button class="pill-action-btn primary" id="btn-pl-play-all">Play All</button>
            <button class="pill-action-btn" id="btn-pl-add-files">+ Add Songs</button>
            <button class="pill-action-btn" id="btn-pl-back">All Playlists</button>
          </div>
        </div>
      `;
      elLibraryContent.appendChild(banner);

      banner.querySelector('#btn-pl-play-all').addEventListener('click', () => playPlaylist(pl.id));
      banner.querySelector('#btn-pl-add-files').addEventListener('click', () => triggerImportFiles(pl.id));
      banner.querySelector('#btn-pl-back').addEventListener('click', () => {
        selectedPlaylistId = null;
        renderLibrary();
      });

      const list = document.createElement('div');
      list.className = 'song-list';
      if (tracks.length === 0) {
        list.innerHTML = `<div class="empty-state">This playlist is empty. Click "+ Add Songs" to import audio files.</div>`;
      } else {
        tracks.forEach((t) => list.appendChild(renderSongRow(t)));
      }
      elLibraryContent.appendChild(list);
      return;
    }
  }

  // Show all real playlists + full song contents
  const header = document.createElement('div');
  header.className = 'section-header';
  header.innerHTML = `<h2>All <span class="accent">Playlists</span></h2>
    <div style="display:flex; gap:8px;">
      <button class="pill-action-btn" id="btn-lib-rescan">Scan Laptop</button>
      <button class="pill-action-btn primary" id="btn-lib-new-pl">+ New Playlist</button>
    </div>`;
  elLibraryContent.appendChild(header);
  header.querySelector('#btn-lib-rescan').addEventListener('click', () => scanLaptopMusic({ forcePlayIfEmpty: true }));
  header.querySelector('#btn-lib-new-pl').addEventListener('click', openCreatePlaylistModal);

  if (library.playlists.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = isScanningLibrary
      ? 'Scanning your laptop for real audio files...'
      : 'No audio files found in Music or Downloads. Click <strong>Scan Laptop</strong> or <strong>+</strong> to add songs.';
    elLibraryContent.appendChild(empty);
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'playlists-grid';
  library.playlists.forEach((pl) => grid.appendChild(renderPlaylistCard(pl, map)));
  elLibraryContent.appendChild(grid);

  const allHdr = document.createElement('div');
  allHdr.className = 'section-header';
  allHdr.innerHTML = `<h2>Playlist <span class="accent">Songs</span></h2>
    <span class="muted-count">${library.tracks.length} ${library.tracks.length === 1 ? 'song' : 'songs'}</span>`;
  elLibraryContent.appendChild(allHdr);

  const list = document.createElement('div');
  list.className = 'song-list';
  library.tracks.forEach((t) => list.appendChild(renderSongRow(t)));
  elLibraryContent.appendChild(list);
}

function renderFavorites() {
  const liked = library.tracks.filter((t) => t.liked);
  elFavoritesCount.textContent = `${liked.length} ${liked.length === 1 ? 'song' : 'songs'}`;
  elFavoritesList.innerHTML = '';
  if (liked.length === 0) {
    elFavoritesList.innerHTML = `<div class="empty-state">No liked songs yet. Click the heart icon on any playing song!</div>`;
    return;
  }
  liked.forEach((t) => elFavoritesList.appendChild(renderSongRow(t)));
}

function renderActiveView() {
  if (currentView === 'home') renderHome();
  else if (currentView === 'search') renderSearch();
  else if (currentView === 'library') renderLibrary();
  else if (currentView === 'favorites') renderFavorites();
  else if (currentView === 'settings') renderSettings();
}

// ── Glass & Appearance Settings ───────────────────────────────────────────────
let backdropInvokePending = false;
let latestBackdropArgs = null;

function clampAppearance(val, min, max, fallback) {
  const num = Number(val);
  return Number.isFinite(num) ? Math.max(min, Math.min(max, Math.round(num))) : fallback;
}

function syncNativeBackdrop(blurPx, opacityPct) {
  if (!window.__TAURI_INTERNALS__) return;
  latestBackdropArgs = { blurPx, opacityPct };
  if (backdropInvokePending) return;
  backdropInvokePending = true;
  requestAnimationFrame(async () => {
    backdropInvokePending = false;
    const args = latestBackdropArgs;
    if (!args) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('set_window_backdrop', {
        blurPx: args.blurPx,
        opacityPct: args.opacityPct,
      });
    } catch {
      // ignore if outside Tauri desktop runtime
    }
  });
}

function applyAppearance({ opacityPct, blurPx }) {
  const op = clampAppearance(opacityPct, 0, 100, DEFAULT_APPEARANCE.opacityPct);
  const blur = clampAppearance(blurPx, 0, 60, DEFAULT_APPEARANCE.blurPx);
  const t = op / 100;

  // Keep slight frosted specular at low opacities, then taper completely to 0 at 90%..100% so 100% is pure #000000.
  const specular =
    t < 0.2
      ? 0.02 + (t / 0.2) * 0.065
      : Math.max(0, 0.085 * (1 - (t - 0.2) / 0.7));

  // Scale black background opacity all the way from 0% (clear glass) to 100% (#000000 solid black).
  const windowBlack = op === 100 ? 1 : Math.pow(t, 0.95);
  const shade = op === 100 ? 1 : Math.min(1, windowBlack + (1 - windowBlack) * (0.04 + 0.08 * Math.min(1, t * 4)));
  const panelBlack = op === 100 ? 1 : Math.min(1, windowBlack + (1 - windowBlack) * (0.03 + 0.14 * Math.min(1, t * 4)));
  const panelAlpha = specular * 0.9;
  const blurFactor = blur / 60;
  const sheenOpacity = op >= 98 ? 0 : Math.max(0, 1 - Math.pow(t, 1.35)) * (blur > 0 ? 0.45 + 0.55 * blurFactor : 0.25);
  const frost = blurFactor * (1 - t);
  const sat = 1 + 0.6 * blurFactor * (1 - t);

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--glass-alpha', specular.toFixed(3));
  rootStyle.setProperty('--glass-black', windowBlack.toFixed(3));
  rootStyle.setProperty('--glass-shade', shade.toFixed(3));
  rootStyle.setProperty('--glass-panel-alpha', panelAlpha.toFixed(3));
  rootStyle.setProperty('--glass-panel-black', panelBlack.toFixed(3));
  rootStyle.setProperty('--glass-sheen-opacity', sheenOpacity.toFixed(3));
  rootStyle.setProperty('--glass-blur', `${blur}px`);
  rootStyle.setProperty('--glass-frost', frost.toFixed(3));
  rootStyle.setProperty('--glass-sat', sat.toFixed(2));

  elGlassOpacitySlider.value = op;
  elGlassOpacityVal.textContent = `${op}%`;
  paintSlider(elGlassOpacitySlider);

  elGlassBlurSlider.value = blur;
  elGlassBlurVal.textContent = `${blur}px`;
  paintSlider(elGlassBlurSlider);

  syncNativeBackdrop(blur, op);
}

function loadAppearance() {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        opacityPct: clampAppearance(parsed.opacityPct, 0, 100, DEFAULT_APPEARANCE.opacityPct),
        blurPx: clampAppearance(parsed.blurPx, 0, 60, DEFAULT_APPEARANCE.blurPx),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_APPEARANCE };
}

function saveAppearance(cfg) {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function renderSettings() {
  paintSlider(elGlassOpacitySlider);
  paintSlider(elGlassBlurSlider);
  paintBalanceSlider();
  renderEqCurve();
}

function paintBalanceSlider() {
  const val = parseFloat(elBalanceSlider.value) || 0;
  const pct = ((val + 100) / 200) * 100;
  const start = Math.min(50, pct);
  const end = Math.max(50, pct);
  elBalanceSlider.style.background = `linear-gradient(90deg, rgba(255,255,255,0.16) ${start}%, #9333ea 50%, #c026d3 ${end}%, rgba(255,255,255,0.16) ${end}%)`;
}

function gainToY(db) {
  // Map -12..+12 dB to 72..12 inside 84px viewBox height
  return 42 - (db / 12) * 30;
}

function yToGain(yPx, boxHeight) {
  const norm = (yPx / boxHeight) * 84;
  return Math.max(-12, Math.min(12, ((42 - norm) / 30) * 12));
}

function buildSmoothSpline(pts) {
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function renderEqCurve() {
  const xs = [26, 94, 160, 226, 294];
  const pts = eqGains.map((db, i) => ({ x: xs[i], y: gainToY(db) }));
  const lineD = buildSmoothSpline(pts);
  const areaD = `${lineD} L 320 ${pts[pts.length - 1].y} L 320 84 L 0 84 L 0 ${pts[0].y} Z`;
  elEqLinePath.setAttribute('d', lineD);
  elEqAreaPath.setAttribute('d', areaD);

  elEqNodesWrap.innerHTML = '';
  pts.forEach((pt, idx) => {
    const dot = document.createElement('div');
    dot.className = 'eq-node';
    dot.style.left = `${(pt.x / 320) * 100}%`;
    dot.style.top = `${(pt.y / 84) * 100}%`;
    dot.title = `${eqGains[idx].toFixed(1)} dB`;

    dot.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      const box = document.getElementById('eq-canvas-box').getBoundingClientRect();
      const onMove = (moveEv) => {
        const relY = Math.max(8, Math.min(box.height - 8, moveEv.clientY - box.top));
        eqGains[idx] = Math.round(yToGain(relY, box.height) * 2) / 2;
        activeEqPreset = 'custom';
        document.querySelectorAll('.eq-pill').forEach((p) => p.classList.remove('active'));
        engine.setEqGains(eqGains);
        renderEqCurve();
        saveAudioPrefs();
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    elEqNodesWrap.appendChild(dot);
  });
}

function saveAudioPrefs() {
  try {
    localStorage.setItem(
      AUDIO_PREFS_KEY,
      JSON.stringify({
        musicPath: elMusicPathInput.value,
        soundEnabled: elToggleSoundDsp.checked,
        quality: elAudioQualitySelect.value,
        eqPreset: activeEqPreset,
        eqGains,
        balance: parseInt(elBalanceSlider.value, 10) || 0,
        normalize: elToggleNormalize.checked,
        autoPlayNext: elToggleAutoplayNext.checked,
        speed: elPlaybackSpeedSelect.value,
      })
    );
  } catch {
    // ignore storage errors
  }
}

function loadAudioPrefs() {
  try {
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p.musicPath) elMusicPathInput.value = p.musicPath;
    if (typeof p.soundEnabled === 'boolean') elToggleSoundDsp.checked = p.soundEnabled;
    if (p.quality) elAudioQualitySelect.value = p.quality;
    if (Array.isArray(p.eqGains) && p.eqGains.length === 5) eqGains = p.eqGains;
    if (p.eqPreset) activeEqPreset = p.eqPreset;
    if (typeof p.balance === 'number') elBalanceSlider.value = p.balance;
    if (typeof p.normalize === 'boolean') elToggleNormalize.checked = p.normalize;
    if (typeof p.autoPlayNext === 'boolean') {
      autoPlayNext = p.autoPlayNext;
      elToggleAutoplayNext.checked = p.autoPlayNext;
    }
    if (p.speed) elPlaybackSpeedSelect.value = p.speed;
  } catch {
    // ignore
  }

  engine.setSoundEnabled(elToggleSoundDsp.checked);
  engine.setEqGains(eqGains);
  engine.setBalance((parseInt(elBalanceSlider.value, 10) || 0) / 100);
  engine.setNormalization(elToggleNormalize.checked);
  engine.setPlaybackRate(parseFloat(elPlaybackSpeedSelect.value) || 1);

  document.querySelectorAll('.eq-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === activeEqPreset);
  });
  paintBalanceSlider();
  renderEqCurve();
}

async function populateOutputDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter((d) => d.kind === 'audiooutput' && d.label);
    if (outputs.length > 0) {
      elOutputDeviceSelect.innerHTML = outputs
        .map((d) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label)}</option>`)
        .join('');
    }
  } catch {
    // keep default options
  }
}

let isShowLyricsOpen = false;

function formatLyricsText(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\[(?:ti|ar|al|au|length|by|offset|re|ve):[^\]]*\]/gi, '').replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join('\n')
    .trim();
}

function renderShowLyrics(track = library.getTrack(currentTrackId)) {
  if (!elShowLyricsBtn || !elShowLyricsPanel || !elShowLyricsBody) return;
  elShowLyricsBtn.classList.toggle('active', isShowLyricsOpen);
  elShowLyricsBtn.setAttribute('aria-pressed', isShowLyricsOpen ? 'true' : 'false');
  elShowMode.classList.toggle('lyrics-open', isShowLyricsOpen);
  elShowLyricsPanel.classList.toggle('hidden', !isShowLyricsOpen);

  if (!isShowLyricsOpen) return;

  const cleaned = formatLyricsText(track?.lyrics);
  if (cleaned) {
    elShowLyricsBody.innerHTML = `<div class="show-lyrics-text">${escapeHtml(cleaned)}</div>`;
  } else {
    elShowLyricsBody.innerHTML = `<div class="show-lyrics-empty">No lyrics<small>There is no lyrics available for this song.</small></div>`;
  }
  elShowLyricsBody.scrollTop = 0;
}

function updateNowPlayingUI(track, customCurrentSecs = null) {
  if (!track) return;
  elNpCover.src = track.cover;
  elNpTitle.textContent = track.title;
  elNpArtist.textContent = track.artist;
  elNpLike.classList.toggle('liked', Boolean(track.liked));

  elShowCover.src = track.cover;
  elShowTitle.textContent = track.title;
  elShowArtist.textContent = track.artist;
  renderShowLyrics(track);

  const total = Math.max(1, track.durationSecs || 186);
  const cur = customCurrentSecs !== null ? customCurrentSecs : 0;
  elProgressSlider.max = total;
  elProgressSlider.value = cur;
  paintSlider(elProgressSlider);
  elTimeCurrent.textContent = formatDuration(cur);
  elTimeTotal.textContent = formatDuration(total);

  elShowProgressSlider.max = total;
  elShowProgressSlider.value = cur;
  paintSlider(elShowProgressSlider);
  elShowTimeCurrent.textContent = formatDuration(cur);
  elShowTimeTotal.textContent = formatDuration(total);
}

function syncPlayPauseIcon(playing) {
  elPlayPauseBtn.innerHTML = playing ? pauseSvg() : playSvg();
  elShowPlayPauseBtn.innerHTML = playing ? pauseSvg() : playSvg();
  elShowVinyl.classList.toggle('spinning', Boolean(playing && hasInitializedAudio));
}

function openShowMode() {
  elAppWindow.classList.add('in-show-mode');
  elShowMode.classList.remove('hidden');
  elShowMode.setAttribute('aria-hidden', 'false');
  renderShowLyrics();
  paintSlider(elShowProgressSlider);
  paintSlider(elShowVolumeSlider);
}

function closeShowMode() {
  isShowLyricsOpen = false;
  renderShowLyrics();
  elAppWindow.classList.remove('in-show-mode');
  elShowMode.classList.add('hidden');
  elShowMode.setAttribute('aria-hidden', 'true');
  if (currentView !== 'home') {
    switchView('home');
  }
}

// ── Playback Actions ──────────────────────────────────────────────────────────
async function playTrackById(trackId, { startTime = 0, autoplay = true } = {}) {
  const track = library.getTrack(trackId);
  if (!track) return;

  currentTrackId = track.id;
  hasInitializedAudio = true;
  if (autoplay) {
    library.recordPlayed(track.id);
  }
  updateNowPlayingUI(track, startTime);
  renderActiveView();
  await engine.loadTrack(track, { startTime, autoplay });
}

function playPlaylist(playlistId) {
  const pl = library.playlists.find((p) => p.id === playlistId);
  if (!pl || pl.trackIds.length === 0) return;
  queueIds = [...pl.trackIds];
  playTrackById(queueIds[0]);
}

function playNext(autoEnded = false) {
  if (autoEnded && repeatMode === 'one') {
    engine.seek(0);
    engine.play();
    return;
  }
  if (queueIds.length === 0) return;

  if (isShuffle && queueIds.length > 1) {
    const candidates = queueIds.filter((id) => id !== currentTrackId);
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    playTrackById(pick);
    return;
  }

  const idx = queueIds.indexOf(currentTrackId);
  if (idx === -1) {
    playTrackById(queueIds[0]);
  } else if (idx + 1 < queueIds.length) {
    playTrackById(queueIds[idx + 1]);
  } else if (repeatMode === 'all' || !autoEnded) {
    playTrackById(queueIds[0]);
  }
}

function playPrev() {
  if (engine.audio.currentTime > 3) {
    engine.seek(0);
    return;
  }
  if (queueIds.length === 0) return;
  const idx = queueIds.indexOf(currentTrackId);
  const prevIdx = idx <= 0 ? queueIds.length - 1 : idx - 1;
  playTrackById(queueIds[prevIdx]);
}

// ── Navigation ────────────────────────────────────────────────────────────────
function switchView(viewName) {
  if (viewName !== 'settings') {
    lastNonSettingsView = viewName;
  }
  currentView = viewName;
  document.querySelectorAll('.nav-btn[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${viewName}`);
  });
  renderActiveView();
}

async function scanLaptopMusic({ customDir = null, forcePlayIfEmpty = false } = {}) {
  isScanningLibrary = true;
  renderActiveView();

  try {
    let rawTracks = [];
    let scannedDirs = [];

    if (window.__TAURI_INTERNALS__) {
      const { invoke } = await import('@tauri-apps/api/core');
      const items = customDir
        ? await invoke('scan_audio_paths', { paths: [customDir] })
        : await invoke('scan_default_music_dirs');
      scannedDirs = customDir ? [customDir] : ['Music & Downloads'];
      rawTracks = (items || []).map((m) => ({
        title: m.title,
        artist: m.artist,
        album: m.album,
        folderName: m.folderName,
        durationSecs: m.durationSecs,
        coverDataUrl: m.coverDataUrl,
        lyrics: m.lyrics || null,
        filePath: m.path,
      }));
    } else {
      const url = customDir
        ? `/api/local-music?dir=${encodeURIComponent(customDir)}`
        : '/api/local-music';
      const resp = await fetch(url);
      if (resp.ok) {
        const data = await resp.json();
        scannedDirs = data.scannedDirs || [];
        rawTracks = data.tracks || [];
      }
    }

    if (scannedDirs.length > 0 && elMusicPathInput) {
      elMusicPathInput.value = scannedDirs.join(' ; ');
    }

    if (rawTracks.length > 0) {
      library.ingestLocalTracks(rawTracks, { replaceExisting: Boolean(customDir) });
      queueIds = library.tracks.map((t) => t.id);

      if (!currentTrackId || !library.getTrack(currentTrackId) || forcePlayIfEmpty) {
        const first = library.tracks[0];
        currentTrackId = first.id;
        updateNowPlayingUI(first, 0);
        await engine.loadTrack(first, { startTime: 0, autoplay: false });
        syncPlayPauseIcon(false);
      }
    }
  } catch (err) {
    console.warn('Laptop music scan error:', err?.message || err);
  } finally {
    isScanningLibrary = false;
    renderActiveView();
  }
}

// ── File / Folder Import (Tauri + Browser Fallback) ───────────────────────────
let pendingImportPlaylistId = null;

async function triggerImportFiles(targetPlaylistId = null) {
  pendingImportPlaylistId = targetPlaylistId;
  elAddPopover.classList.add('hidden');

  if (window.__TAURI_INTERNALS__) {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const { invoke } = await import('@tauri-apps/api/core');
      const selected = await open({
        multiple: true,
        filters: [
          {
            name: 'Audio Files',
            extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus'],
          },
        ],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      const metadataList = await invoke('scan_audio_paths', { paths });
      const mapped = metadataList.map((m) => ({
        title: m.title,
        artist: m.artist,
        album: m.album,
        folderName: m.folderName,
        durationSecs: m.durationSecs,
        coverDataUrl: m.coverDataUrl,
        lyrics: m.lyrics || null,
        filePath: m.path,
      }));
      const added = library.ingestLocalTracks(mapped, { targetPlaylistId });
      if (added.length > 0) {
        queueIds = library.tracks.map((t) => t.id);
        renderActiveView();
        playTrackById(added[0].id);
      }
      return;
    } catch (e) {
      console.warn('Tauri dialog import failed, falling back:', e);
    }
  }

  elBrowserFileInput.value = '';
  elBrowserFileInput.click();
}

async function triggerImportFolder() {
  elAddPopover.classList.add('hidden');
  if (window.__TAURI_INTERNALS__) {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const folder = await open({ directory: true, multiple: false });
      if (!folder) return;
      elMusicPathInput.value = folder;
      saveAudioPrefs();
      await scanLaptopMusic({ customDir: folder, forcePlayIfEmpty: true });
      return;
    } catch (e) {
      console.warn('Tauri folder scan failed:', e);
    }
  }
  elBrowserFileInput.click();
}

elBrowserFileInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  const parsed = files.map((file) => {
    const baseName = file.name.replace(/\.[^/.]+$/, '');
    const parts = baseName.split(' - ');
    return {
      title: parts.length > 1 ? parts.slice(1).join(' - ').trim() : baseName,
      artist: parts.length > 1 ? parts[0].trim() : 'Local File',
      album: 'Imported',
      folderName: 'Imported Files',
      durationSecs: 0,
      cover: buildFallbackCover(baseName),
      objectUrl: URL.createObjectURL(file),
    };
  });

  const added = library.ingestLocalTracks(parsed, { targetPlaylistId: pendingImportPlaylistId });
  pendingImportPlaylistId = null;
  if (added.length > 0) {
    queueIds = library.tracks.map((t) => t.id);
    renderActiveView();
    playTrackById(added[0].id);
  }
});

// ── Modals ────────────────────────────────────────────────────────────────────
let modalConfirmHandler = null;

function closeModal() {
  elModalBackdrop.classList.add('hidden');
  modalConfirmHandler = null;
}

function openCreatePlaylistModal() {
  elAddPopover.classList.add('hidden');
  elModalTitle.textContent = 'Create Playlist';
  elModalBody.innerHTML = `
    <input type="text" id="new-playlist-name" class="modal-input" placeholder="Playlist name (e.g. Late Night Drive)" />
  `;
  elModalBackdrop.classList.remove('hidden');
  const input = document.getElementById('new-playlist-name');
  input.focus();

  modalConfirmHandler = () => {
    const pl = library.createPlaylist(input.value, [currentTrackId]);
    if (pl) {
      selectedPlaylistId = pl.id;
      switchView('library');
      closeModal();
    }
  };
}

function openAddToPlaylistModal(track) {
  elModalTitle.textContent = `Options · ${track.title}`;
  const customPls = library.customPlaylists;
  elModalBody.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:6px; max-height:220px; overflow-y:auto;">
      <button class="popover-item" id="mod-toggle-like">
        ${track.liked ? '♥ Remove from Liked Songs' : '♡ Add to Liked Songs'}
      </button>
      <div style="font-size:11.5px; color:rgba(255,255,255,0.5); padding:6px 10px 2px;">Add to playlist:</div>
      ${customPls.length > 0
      ? customPls
        .map(
          (pl) =>
            `<button class="popover-item mod-pl-pick" data-pl="${pl.id}">+ ${escapeHtml(pl.name)}</button>`
        )
        .join('')
      : `<button class="popover-item" id="mod-create-pl">+ Create New Playlist with Song…</button>`
    }
    </div>
  `;
  elModalBackdrop.classList.remove('hidden');
  elModalConfirm.classList.add('hidden');

  document.getElementById('mod-toggle-like').addEventListener('click', () => {
    library.toggleLike(track.id);
    if (track.id === currentTrackId) {
      elNpLike.classList.toggle('liked', Boolean(track.liked));
    }
    renderActiveView();
    elModalConfirm.classList.remove('hidden');
    closeModal();
  });

  const createBtn = document.getElementById('mod-create-pl');
  if (createBtn) {
    createBtn.addEventListener('click', () => {
      elModalConfirm.classList.remove('hidden');
      currentTrackId = track.id;
      openCreatePlaylistModal();
    });
  }

  elModalBody.querySelectorAll('.mod-pl-pick').forEach((btn) => {
    btn.addEventListener('click', () => {
      library.addTrackToPlaylist(btn.dataset.pl, track.id);
      renderActiveView();
      elModalConfirm.classList.remove('hidden');
      closeModal();
    });
  });
}

elModalCancel.addEventListener('click', () => {
  elModalConfirm.classList.remove('hidden');
  closeModal();
});
elModalConfirm.addEventListener('click', () => {
  if (modalConfirmHandler) modalConfirmHandler();
});
elModalBackdrop.addEventListener('click', (e) => {
  if (e.target === elModalBackdrop) {
    elModalConfirm.classList.remove('hidden');
    closeModal();
  }
});

// ── Event Bindings ────────────────────────────────────────────────────────────
function bindEvents() {
  // Nav buttons
  document.querySelectorAll('.nav-btn[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'library') selectedPlaylistId = null;
      switchView(btn.dataset.view);
    });
  });

  document.getElementById('btn-see-all-playlists').addEventListener('click', () => {
    selectedPlaylistId = null;
    switchView('library');
  });

  document.getElementById('btn-see-all-recent').addEventListener('click', () => {
    selectedPlaylistId = null;
    switchView('library');
  });

  // Add popover
  elAddBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    elAddPopover.classList.toggle('hidden');
  });
  document.addEventListener('click', () => elAddPopover.classList.add('hidden'));
  elAddPopover.addEventListener('click', (e) => e.stopPropagation());

  document.getElementById('act-import-files').addEventListener('click', () => triggerImportFiles());
  document.getElementById('act-import-folder').addEventListener('click', triggerImportFolder);
  document.getElementById('act-new-playlist').addEventListener('click', openCreatePlaylistModal);

  // Search input
  elSearchInput.addEventListener('input', renderSearch);

  // Appearance settings sliders
  const handleAppearanceInput = () => {
    const cfg = {
      opacityPct: clampAppearance(elGlassOpacitySlider.value, 0, 100, DEFAULT_APPEARANCE.opacityPct),
      blurPx: clampAppearance(elGlassBlurSlider.value, 0, 60, DEFAULT_APPEARANCE.blurPx),
    };
    applyAppearance(cfg);
    saveAppearance(cfg);
  };
  elGlassOpacitySlider.addEventListener('input', handleAppearanceInput);
  elGlassBlurSlider.addEventListener('input', handleAppearanceInput);
  elResetAppearanceBtn.addEventListener('click', () => {
    applyAppearance(DEFAULT_APPEARANCE);
    saveAppearance(DEFAULT_APPEARANCE);
  });

  // Settings sidebar tabs & controls
  document.querySelectorAll('.settings-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.settings-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.settings-pane').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`stab-${tab.dataset.stab}`)?.classList.add('active');
      if (tab.dataset.stab === 'appearance') {
        paintSlider(elGlassOpacitySlider);
        paintSlider(elGlassBlurSlider);
      }
    });
  });

  elCloseSettingsBtn.addEventListener('click', () => switchView(lastNonSettingsView || 'home'));

  elPickMusicDirBtn.addEventListener('click', async () => {
    await triggerImportFolder();
  });

  elToggleSoundDsp.addEventListener('change', () => {
    engine.setSoundEnabled(elToggleSoundDsp.checked);
    saveAudioPrefs();
  });

  elOutputDeviceSelect.addEventListener('change', () => {
    engine.setOutputDevice(elOutputDeviceSelect.value);
  });

  elAudioQualitySelect.addEventListener('change', saveAudioPrefs);

  document.querySelectorAll('.eq-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      if (!EQ_PRESETS[preset]) return;
      activeEqPreset = preset;
      eqGains = [...EQ_PRESETS[preset]];
      document.querySelectorAll('.eq-pill').forEach((p) => p.classList.toggle('active', p === btn));
      engine.setEqGains(eqGains);
      renderEqCurve();
      saveAudioPrefs();
    });
  });

  elBalanceSlider.addEventListener('input', () => {
    const val = parseInt(elBalanceSlider.value, 10) || 0;
    elSfxBalance.value = val;
    engine.setBalance(val / 100);
    paintBalanceSlider();
    paintSfxBalanceSlider();
    saveAudioPrefs();
  });

  // Sound Effects Mini Window ("Other" button)
  const paintSfxBalanceSlider = () => {
    const val = parseFloat(elSfxBalance.value) || 0;
    const pct = ((val + 100) / 200) * 100;
    const start = Math.min(50, pct);
    const end = Math.max(50, pct);
    elSfxBalance.style.background = `linear-gradient(90deg, rgba(255,255,255,0.16) ${start}%, #9333ea 50%, #c026d3 ${end}%, rgba(255,255,255,0.16) ${end}%)`;
  };

  const paintCenteredSlider = (slider) => {
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    if (min < 0 && max > 0) {
      const val = parseFloat(slider.value) || 0;
      const pct = ((val - min) / (max - min)) * 100;
      const start = Math.min(50, pct);
      const end = Math.max(50, pct);
      slider.style.background = `linear-gradient(90deg, rgba(255,255,255,0.16) ${start}%, #9333ea 50%, #c026d3 ${end}%, rgba(255,255,255,0.16) ${end}%)`;
    } else {
      paintSlider(slider);
    }
  };

  const syncSfxUI = () => {
    const s = engine.sfx;
    elSfxEcho.value = s.echo;
    elSfxReverb.value = s.reverb;
    elSfxFlanger.value = s.flanger;
    elSfxChorus.value = s.chorus;
    elSfxBass.value = s.bassDb;
    elSfxStereo.value = s.stereoEnhance;
    elSfxSpeed.value = Math.round(s.speed * 100);
    elSfxTempo.value = Math.round(s.tempo * 100);
    elSfxPitch.value = s.pitchSemis;
    elSfxBalance.value = parseInt(elBalanceSlider.value, 10) || 0;

    elSfxVoiceRemover.checked = Boolean(s.voiceRemover);
    elSfxFadePause.checked = Boolean(s.fadePause);
    elSfxFadeSeek.checked = Boolean(s.fadeSeek);

    document.getElementById('sfx-val-echo').textContent = `${s.echo}%`;
    document.getElementById('sfx-val-reverb').textContent = `${s.reverb}%`;
    document.getElementById('sfx-val-flanger').textContent = `${s.flanger}%`;
    document.getElementById('sfx-val-chorus').textContent = `${s.chorus}%`;
    document.getElementById('sfx-val-bass').textContent = `${s.bassDb > 0 ? '+' : ''}${s.bassDb} dB`;
    document.getElementById('sfx-val-stereo').textContent = `${s.stereoEnhance}%`;
    document.getElementById('sfx-val-speed').textContent = `${s.speed.toFixed(2)}×`;
    document.getElementById('sfx-val-tempo').textContent = `${s.tempo.toFixed(2)}×`;
    document.getElementById('sfx-val-pitch').textContent = `${s.pitchSemis > 0 ? '+' : ''}${s.pitchSemis} st`;

    document.querySelectorAll('.sfx-slider').forEach((sl) => {
      if (sl === elSfxBalance) paintSfxBalanceSlider();
      else paintCenteredSlider(sl);
    });
  };

  const saveSfxPrefs = () => {
    try {
      localStorage.setItem(SFX_PREFS_KEY, JSON.stringify(engine.sfx));
    } catch {
      // ignore
    }
  };

  const loadSfxPrefs = () => {
    try {
      const raw = localStorage.getItem(SFX_PREFS_KEY);
      if (raw) {
        engine.setSfx(JSON.parse(raw));
      }
    } catch {
      // ignore
    }
    syncSfxUI();
  };

  const applySfxFromInputs = () => {
    engine.setSfx({
      echo: parseInt(elSfxEcho.value, 10) || 0,
      reverb: parseInt(elSfxReverb.value, 10) || 0,
      flanger: parseInt(elSfxFlanger.value, 10) || 0,
      chorus: parseInt(elSfxChorus.value, 10) || 0,
      bassDb: parseFloat(elSfxBass.value) || 0,
      stereoEnhance: parseInt(elSfxStereo.value, 10) || 0,
      speed: (parseInt(elSfxSpeed.value, 10) || 100) / 100,
      tempo: (parseInt(elSfxTempo.value, 10) || 100) / 100,
      pitchSemis: parseInt(elSfxPitch.value, 10) || 0,
      voiceRemover: elSfxVoiceRemover.checked,
      fadePause: elSfxFadePause.checked,
      fadeSeek: elSfxFadeSeek.checked,
    });
    syncSfxUI();
    saveSfxPrefs();
  };

  loadSfxPrefs();

  const openSfxMiniWindow = () => {
    syncSfxUI();
    elSfxBackdrop.classList.remove('hidden');
  };
  const closeSfxMiniWindow = () => elSfxBackdrop.classList.add('hidden');

  elEqOtherBtn.addEventListener('click', openSfxMiniWindow);
  elSfxCloseX.addEventListener('click', closeSfxMiniWindow);
  elSfxCloseBtn.addEventListener('click', closeSfxMiniWindow);
  elSfxBackdrop.addEventListener('click', (e) => {
    if (e.target === elSfxBackdrop) closeSfxMiniWindow();
  });

  [elSfxEcho, elSfxReverb, elSfxFlanger, elSfxChorus, elSfxBass, elSfxStereo, elSfxSpeed, elSfxTempo, elSfxPitch].forEach((sl) => {
    sl.addEventListener('input', applySfxFromInputs);
  });

  [elSfxVoiceRemover, elSfxFadePause, elSfxFadeSeek].forEach((chk) => {
    chk.addEventListener('change', applySfxFromInputs);
  });

  elSfxBalance.addEventListener('input', () => {
    const val = parseInt(elSfxBalance.value, 10) || 0;
    elBalanceSlider.value = val;
    engine.setBalance(val / 100);
    paintBalanceSlider();
    paintSfxBalanceSlider();
    saveAudioPrefs();
  });

  // Right-click any SFX slider to reset to its default value
  document.querySelectorAll('.sfx-slider').forEach((sl) => {
    sl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const def = sl.dataset.default;
      if (def !== undefined) {
        sl.value = def;
        if (sl === elSfxBalance) {
          elBalanceSlider.value = def;
          engine.setBalance(0);
          paintBalanceSlider();
          paintSfxBalanceSlider();
          saveAudioPrefs();
        } else {
          applySfxFromInputs();
        }
      }
    });
  });

  elSfxResetBtn.addEventListener('click', () => {
    engine.setSfx({ ...DEFAULT_SFX });
    elBalanceSlider.value = 0;
    engine.setBalance(0);
    paintBalanceSlider();
    saveAudioPrefs();
    syncSfxUI();
    saveSfxPrefs();
  });

  elToggleNormalize.addEventListener('change', () => {
    engine.setNormalization(elToggleNormalize.checked);
    saveAudioPrefs();
  });

  elToggleAutoplayNext.addEventListener('change', () => {
    autoPlayNext = elToggleAutoplayNext.checked;
    saveAudioPrefs();
  });

  elPlaybackSpeedSelect.addEventListener('change', () => {
    engine.setPlaybackRate(parseFloat(elPlaybackSpeedSelect.value) || 1);
    saveAudioPrefs();
  });

  document.getElementById('btn-set-import-files').addEventListener('click', () => triggerImportFiles());
  document.getElementById('btn-set-import-folder').addEventListener('click', triggerImportFolder);

  // Keyboard shortcuts (capture phase; only active when this application window is in focus)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!document.hasFocus() || document.hidden) return;
      const active = document.activeElement;
      const isTypingInput =
        active &&
        (active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          (active.tagName === 'INPUT' && !['range', 'checkbox', 'button'].includes(active.type)));
      if (isTypingInput) return;

      if (e.code === 'Escape' && !elSfxBackdrop.classList.contains('hidden')) {
        elSfxBackdrop.classList.add('hidden');
        return;
      }
      if (e.code === 'Escape' && elAppWindow.classList.contains('in-show-mode')) {
        closeShowMode();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          handleTogglePlay();
        }
      } else if (e.code === 'ArrowRight') {
        engine.seek((engine.audio.currentTime || 0) + 5);
      } else if (e.code === 'ArrowLeft') {
        engine.seek(Math.max(0, (engine.audio.currentTime || 0) - 5));
      } else if (e.key.toLowerCase() === 'm') {
        handleMuteToggle();
      } else if (e.key.toLowerCase() === 'l') {
        elNpLike.click();
      }
    },
    { capture: true }
  );

  window.addEventListener(
    'keyup',
    (e) => {
      if (!document.hasFocus() || document.hidden) return;
      if (e.code === 'Space') {
        const active = document.activeElement;
        const isTypingInput =
          active &&
          (active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT' ||
            (active.tagName === 'INPUT' && !['range', 'checkbox', 'button'].includes(active.type)));
        if (!isTypingInput) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    },
    { capture: true }
  );

  // Open / Exit Show Mode when clicking right-side Now Playing panel or anywhere in Show Mode
  elNowPlayingPanel.addEventListener('click', (e) => {
    if (e.target.closest('button, input, .slider-wrap')) return;
    openShowMode();
  });
  elShowMode.addEventListener('click', (e) => {
    if (e.target.closest('button, input, .slider-wrap, .show-progress, .show-lyrics-panel')) return;
    closeShowMode();
  });
  elShowLyricsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    isShowLyricsOpen = !isShowLyricsOpen;
    renderShowLyrics();
  });

  // Transport & Now Playing
  const handleTogglePlay = async () => {
    if (!currentTrackId) {
      if (library.tracks.length > 0) {
        await playTrackById(library.tracks[0].id, { startTime: 0, autoplay: true });
      }
      return;
    }
    if (!hasInitializedAudio) {
      await playTrackById(currentTrackId, { startTime: 0, autoplay: true });
      return;
    }
    await engine.togglePlay();
  };
  elPlayPauseBtn.addEventListener('click', handleTogglePlay);
  elShowPlayPauseBtn.addEventListener('click', handleTogglePlay);

  elNextBtn.addEventListener('click', () => playNext(false));
  elShowNextBtn.addEventListener('click', () => playNext(false));
  elPrevBtn.addEventListener('click', playPrev);
  elShowPrevBtn.addEventListener('click', playPrev);

  const handleToggleShuffle = () => {
    isShuffle = !isShuffle;
    elShuffleBtn.classList.toggle('active-mode', isShuffle);
    elShowShuffleBtn.classList.toggle('active-mode', isShuffle);
  };
  elShuffleBtn.addEventListener('click', handleToggleShuffle);
  elShowShuffleBtn.addEventListener('click', handleToggleShuffle);

  const handleToggleRepeat = () => {
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    const active = repeatMode !== 'off';
    elRepeatBtn.classList.toggle('active-mode', active);
    elRepeatBtn.title = `Repeat: ${repeatMode}`;
    elShowRepeatBtn.classList.toggle('active-mode', active);
    elShowRepeatBtn.title = `Repeat: ${repeatMode}`;
  };
  elRepeatBtn.addEventListener('click', handleToggleRepeat);
  elShowRepeatBtn.addEventListener('click', handleToggleRepeat);

  elNpLike.addEventListener('click', () => {
    const liked = library.toggleLike(currentTrackId);
    elNpLike.classList.toggle('liked', liked);
    if (currentView === 'favorites') renderFavorites();
  });

  elNpMore.addEventListener('click', () => {
    const t = library.getTrack(currentTrackId);
    if (t) openAddToPlaylistModal(t);
  });

  // Progress sliders (main + show mode)
  const bindProgressSlider = (slider) => {
    slider.addEventListener('input', () => {
      isSeeking = true;
      const val = parseFloat(slider.value) || 0;
      elProgressSlider.value = val;
      elShowProgressSlider.value = val;
      paintSlider(elProgressSlider);
      paintSlider(elShowProgressSlider);
      elTimeCurrent.textContent = formatDuration(val);
      elShowTimeCurrent.textContent = formatDuration(val);
    });
    slider.addEventListener('change', async () => {
      const val = parseFloat(slider.value) || 0;
      if (!hasInitializedAudio) {
        await playTrackById(currentTrackId, { startTime: val, autoplay: true });
      } else {
        engine.seek(val);
      }
      isSeeking = false;
    });
  };
  bindProgressSlider(elProgressSlider);
  bindProgressSlider(elShowProgressSlider);

  // Volume sliders & mute (main + show mode)
  const syncVolumeUI = (pct, muted) => {
    elVolumeSlider.value = pct;
    elShowVolumeSlider.value = pct;
    elVolumePct.textContent = `${pct}%`;
    paintSlider(elVolumeSlider);
    paintSlider(elShowVolumeSlider);
    const svg = volumeSvg(muted, pct);
    elMuteBtn.innerHTML = svg;
    elShowMuteBtn.innerHTML = svg;
  };

  const bindVolumeSlider = (slider) => {
    slider.addEventListener('input', () => {
      const pct = parseInt(slider.value, 10) || 0;
      engine.setVolume(pct / 100);
      syncVolumeUI(pct, engine.muted);
    });
  };
  bindVolumeSlider(elVolumeSlider);
  bindVolumeSlider(elShowVolumeSlider);

  const handleMuteToggle = () => {
    const muted = engine.toggleMute();
    const pct = muted ? 0 : Math.round(engine.volume * 100);
    syncVolumeUI(pct, muted);
  };
  elMuteBtn.addEventListener('click', handleMuteToggle);
  elShowMuteBtn.addEventListener('click', handleMuteToggle);

  // Audio engine callbacks
  engine.onTimeUpdate = (cur, total) => {
    if (isSeeking) return;
    const max = Math.max(1, total || 1);
    elProgressSlider.max = max;
    elProgressSlider.value = cur;
    paintSlider(elProgressSlider);
    elTimeCurrent.textContent = formatDuration(cur);
    elTimeTotal.textContent = formatDuration(max);

    elShowProgressSlider.max = max;
    elShowProgressSlider.value = cur;
    paintSlider(elShowProgressSlider);
    elShowTimeCurrent.textContent = formatDuration(cur);
    elShowTimeTotal.textContent = formatDuration(max);
  };

  engine.onDurationReady = (dur) => {
    const t = library.getTrack(currentTrackId);
    if (t && t.filePath && dur > 0) {
      t.durationSecs = Math.round(dur);
      elTimeTotal.textContent = formatDuration(dur);
      elShowTimeTotal.textContent = formatDuration(dur);
      renderActiveView();
    }
  };

  engine.onStateChange = (playing) => {
    syncPlayPauseIcon(playing);
  };

  engine.onEnded = () => {
    if (autoPlayNext || repeatMode === 'one') {
      playNext(true);
    }
  };
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// ── Init ──────────────────────────────────────────────────────────────────────
initWindowControls();
applyAppearance(loadAppearance());
loadAudioPrefs();
populateOutputDevices();
bindEvents();
const initialViewParam = new URLSearchParams(window.location.search).get('view');
if (initialViewParam === 'show') {
  renderHome();
  openShowMode();
} else if (initialViewParam === 'sfx') {
  switchView('settings');
  elSfxBackdrop.classList.remove('hidden');
} else if (initialViewParam && ['home', 'search', 'library', 'favorites', 'settings'].includes(initialViewParam)) {
  switchView(initialViewParam);
} else {
  renderHome();
}

const emptyCover = buildFallbackCover('Music');
elNpCover.src = emptyCover;
elShowCover.src = emptyCover;
paintSlider(elProgressSlider);
paintSlider(elShowProgressSlider);
paintSlider(elVolumeSlider);
paintSlider(elShowVolumeSlider);
syncPlayPauseIcon(false);

// Scan laptop Music & Downloads automatically on startup
scanLaptopMusic();
