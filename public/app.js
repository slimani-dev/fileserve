/* fileserve UI — vanilla JS, no build step
   1. helpers & icons   2. state   3. format   4. meta & api   5. menus
   6. sorting & rendering   7. selection   8. details panel   9. actions
   10. dialogs & share   11. uploads   12. player   13. viewer   14. events */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

  const store = {
    get(key, fallback = null) {
      try {
        const value = localStorage.getItem(key);
        return value == null ? fallback : value;
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, String(value)); } catch { /* storage full or blocked */ }
    },
  };

  // ---------------------------------------------------------------- icons

  const svg = (path, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;
  const filled = (path) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${path}</svg>`;

  const I = {
    chevron: svg('<path d="m9 6 6 6-6 6"/>'),
    chevronLeft: svg('<path d="m15 6-6 6 6 6"/>'),
    chevronRight: svg('<path d="m9 6 6 6-6 6"/>'),
    chevronDown: svg('<path d="m6 9 6 6 6-6"/>'),
    arrowUp: svg('<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>'),
    arrowDown: svg('<path d="M12 5v14"/><path d="m18 13-6 6-6-6"/>'),
    moreVert: filled('<circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    check: svg('<path d="m5 12.5 4.6 4.6L19 7.6"/>'),
    external: svg('<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18.5 14.5V19a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V7.5A1.5 1.5 0 0 1 5.5 6H10"/>'),
    download: svg('<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 19.5h16"/>'),
    link: svg('<path d="M10 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 1 0-5.7-5.7L11 6.8"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.6-1.6"/>'),
    x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    eye: svg('<path d="M2.8 12S6.6 5.8 12 5.8 21.2 12 21.2 12 17.4 18.2 12 18.2 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
    warning: svg('<path d="M12 3.8 21 19.8H3z"/><path d="M12 9.6v4.6"/><path d="M12 17.4h.01"/>'),
    folder: svg('<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/>'),
    folderPlus: svg('<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/><path d="M12 12.4v5.2M9.4 15h5.2"/>'),
    folderUp: svg('<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/><path d="M12 18v-5M9.6 15.4 12 13l2.4 2.4"/>'),
    upload: svg('<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>'),
    rename: svg('<path d="M4 20h4l10.2-10.2a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.6 6.4 4 4"/>'),
    copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
    move: svg('<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/><path d="M10 13.4h6M13.6 11l2.6 2.4-2.6 2.4"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M10 11v5M14 11v5"/>'),
    share: svg('<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.3 10.8 7.4-4M8.3 13.2l7.4 4"/>'),
    lock: svg('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
    logout: svg('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/>'),
    person: svg('<circle cx="12" cy="8.2" r="3.4"/><path d="M4.8 20c.7-3.6 3.7-5.6 7.2-5.6s6.5 2 7.2 5.6"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.3"/><path d="M12 7.7h.01"/>'),
    sun: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M4.3 4.3l1.6 1.6M18.1 18.1l1.6 1.6M2.6 12h2.2M19.2 12h2.2M4.3 19.7l1.6-1.6M18.1 5.9l1.6-1.6"/>'),
    moon: svg('<path d="M20.4 14.6A8.4 8.4 0 0 1 9.4 3.6a8.4 8.4 0 1 0 11 11Z"/>'),
    expand: svg('<path d="M14 4h6v6"/><path d="M20 4l-7 7"/><path d="M10 20H4v-6"/><path d="M4 20l7-7"/>'),
    minimize: svg('<rect x="2.8" y="4.6" width="18.4" height="14.8" rx="2.6"/><rect x="12" y="11.2" width="7" height="6" rx="1.2" fill="currentColor" stroke="none"/>'),
    github: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg>',
  };

  const glyphs = {
    dir: '<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/><path d="M3 10.6h18" opacity=".4"/>',
    image: '<rect x="3.2" y="4.6" width="17.6" height="14.8" rx="2.6"/><circle cx="8.7" cy="9.7" r="1.6"/><path d="m4.4 17.6 5.3-5.2 3.3 3.3 2.6-2.5 4 4"/>',
    video: '<rect x="2.8" y="5.4" width="18.4" height="13.2" rx="2.6"/><path d="M10.4 9.4v5.2l4.4-2.6z" fill="currentColor" stroke="none"/>',
    audio: '<path d="M9 18V6.4l9-1.8v11"/><circle cx="6.6" cy="18.2" r="2.4"/><circle cx="15.6" cy="15.8" r="2.4"/>',
    pdf: '<path d="M6 3.6h7.2L18.6 9v11.4H6z"/><path d="M13.2 3.6V9h5.4"/><path d="M9 12.4h6M9 15.4h6M9 18.4h3.6"/>',
    doc: '<path d="M6 3.6h7.2L18.6 9v11.4H6z"/><path d="M13.2 3.6V9h5.4"/><path d="M9 12.4h6M9 15.4h6M9 18.4h3.6"/>',
    sheet: '<rect x="3.6" y="4.4" width="16.8" height="15.2" rx="2.2"/><path d="M3.6 9.4h16.8M9.6 9.4v10.2M15 9.4v10.2"/>',
    slides: '<rect x="3" y="4.4" width="18" height="12.4" rx="2.2"/><path d="M12 16.8V20M8.6 20h6.8"/>',
    archive: '<path d="M4 7.8 5.7 4.2h12.6L20 7.8"/><rect x="4" y="7.8" width="16" height="12" rx="2"/><path d="M12 11.2v5.4M9.7 14h4.6"/>',
    text: '<path d="M6 3.6h7.2L18.6 9v11.4H6z"/><path d="M13.2 3.6V9h5.4"/><path d="M9 13h6M9 16.2h4"/>',
    code: '<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>',
    font: '<path d="M6 19.2 12 4.8l6 14.4M8.5 14.2h7"/>',
    other: '<path d="M6 3.6h7.2L18.6 9v11.4H6z"/><path d="M13.2 3.6V9h5.4"/>',
  };

  const glyph = (kind) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${glyphs[kind] || glyphs.other}</svg>`;

  const KIND_LABELS = {
    dir: 'Folder', image: 'Image', video: 'Video', audio: 'Audio', pdf: 'PDF',
    doc: 'Document', sheet: 'Spreadsheet', slides: 'Presentation', archive: 'Archive',
    text: 'Text', code: 'Code', font: 'Font', other: 'File',
  };
  const kindLabel = (entry) => (entry.dir ? 'Folder' : (KIND_LABELS[entry.kind] || 'File'));

  // ---------------------------------------------------------------- state

  const isPhone = () => matchMedia('(max-width: 760px)').matches;

  const state = {
    path: '',
    data: null,
    results: null,
    error: null,
    loading: true,
    q: '',
    view: store.get('fs.view', 'grid'),
    sort: store.get('fs.sort', 'name'),
    desc: store.get('fs.desc') === '1',
    folders: store.get('fs.folders', 'top'),
    modified: '',
    kinds: new Set(),
    list: [],
    shown: 0,
    scrollPositions: new Map(),
    selection: new Set(),
    anchor: null,
    touchSelect: false,
    skipClick: false,
    openedAt: 0,
    details: store.get('fs.details') === '1' && !isPhone(),
    detailsSheet: false,
    detailsId: null,
    detailsToken: 0,
    feats: {},
    auth: false,
    user: null,
    brand: null,
    disk: null,
    proxyAuth: false,
    proxyChecked: false,
    publicUrl: '',
    shareStore: '',
    loadingMore: false,
    loadCtl: null,
    lb: null,
    mini: null,
    editor: null,
    stopped: false,
    closeModal: null,
    ignorePop: false,
    menu: null,
    rate: 1,
    uploads: [],
    uploadsOpen: false,
    uploadsCollapsed: false,
    uploadSeq: 0,
    uploadRaf: 0,
    refreshTimer: 0,
    folderStats: new Map(),
    token: $('meta[name="stop-token"]')?.content || '',
  };

  const el = {
    app: $('#app'),
    brandMark: $('.brand-mark'),
    brandName: $('.brand-name'),
    workspace: $('#workspace'),
    content: $('#content'),
    crumbs: $('#crumbs'),
    title: $('#title'),
    subtitle: $('#subtitle'),
    q: $('#q'),
    toolbar: $('#toolbar'),
    chipRow: $('#chipRow'),
    sortPill: $('#sortPill'),
    sortLabel: $('#sortLabel'),
    sortArrow: $('#sortArrow'),
    selBar: $('#selBar'),
    newBtn: $('#newBtn'),
    viewSeg: $('#viewSeg'),
    detailsBtn: $('#detailsBtn'),
    details: $('#details'),
    sheetScrim: $('#sheetScrim'),
    refreshBtn: $('#refreshBtn'),
    themeBtn: $('#themeBtn'),
    stopBtn: $('#stopBtn'),
    accountBtn: $('#accountBtn'),
    accountInitial: $('#accountInitial'),
    searchNotice: $('#searchNotice'),
    statusMain: $('#statusMain'),
    statusRight: $('#statusRight'),
    statusDot: $('#statusDot'),
    lb: $('#lightbox'),
    editor: $('#editor'),
    mini: $('#mini'),
    modal: $('#modal'),
    uploads: $('#uploads'),
    toasts: $('#toasts'),
    stopped: $('#stopped'),
    dropzone: $('#dropzone'),
    dropDest: $('#dropDest'),
    fileInput: $('#fileInput'),
    folderInput: $('#folderInput'),
  };

  // ---------------------------------------------------------------- format

  const sizeUnits = ['B', 'KB', 'MB', 'GB', 'TB'];

  function fmtSize(bytes) {
    if (bytes == null) return '—';
    if (bytes <= 0) return '0 B';
    let value = bytes;
    let i = 0;
    while (value >= 1024 && i < sizeUnits.length - 1) { value /= 1024; i += 1; }
    const digits = value >= 100 || i === 0 ? 0 : value >= 10 ? 1 : 2;
    return `${value.toFixed(digits).replace(/\.0+$/, '')} ${sizeUnits[i]}`;
  }

  const dateShort = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
  const dateFull = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  const fmtDate = (ms) => (ms ? dateShort.format(new Date(ms)) : '—');
  const fmtDateFull = (ms) => (ms ? dateFull.format(new Date(ms)) : '—');

  function fmtDuration(seconds) {
    const total = Math.round(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  }

  function expiryLabel(expiresAt) {
    if (expiresAt === null || expiresAt === undefined) return 'Never expires';
    if (expiresAt <= Date.now()) return 'Expired';
    return `Expires ${dateFull.format(new Date(expiresAt))}`;
  }

  function badgeLabel(entry) {
    if (entry.dir) return 'Folder';
    const label = entry.ext || entry.kind;
    return String(label || 'file').toUpperCase().slice(0, 5);
  }

  const encodePath = (p) => String(p || '').split('/').filter(Boolean).map(encodeURIComponent).join('/');
  const rawUrl = (p) => `/${encodePath(p)}`;
  const dirUrl = (p) => { const e = encodePath(p); return e ? `/${e}/` : '/'; };
  const thumbUrl = (entry) => `/_api/thumb?path=${encodeURIComponent(entry.path)}&v=${Math.floor(entry.mtime || 0)}`;
  const previewUrl = (entry) => `/_api/preview?path=${encodeURIComponent(entry.path)}&v=${Math.floor(entry.mtime || 0)}`;

  const PAGE_FIRST = 150;
  const PAGE_REST = 1000;
  const CHUNK = 200;
  const HTML_EXTS = new Set(['html', 'htm', 'xhtml']);
  const PREVIEW_OVER = 2 * 1024 * 1024; // images above this open as a 2048px preview
  const ANIMATED_OVER = 8 * 1024 * 1024; // gif/webp above this open as a still first
  const isHtml = (entry) => HTML_EXTS.has(String(entry.ext || '').toLowerCase());
  const isSvg = (entry) => /^svgz?$/i.test(String(entry.ext || ''));
  const docKind = (entry) => entry.kind === 'pdf' || entry.kind === 'text' || entry.kind === 'code' || isHtml(entry);

  function metaLabel(kind, meta) {
    if (!meta) return '';
    if (kind === 'image' && meta.width && meta.height) return `${meta.width}×${meta.height}`;
    if ((kind === 'video' || kind === 'audio') && meta.duration) return fmtDuration(meta.duration);
    if (kind === 'pdf' && meta.pages) return `${meta.pages}p`;
    return '';
  }

  function metaRows(kind, meta) {
    const rows = [];
    if (meta.width && meta.height) rows.push(['Dimensions', `${meta.width} × ${meta.height}`]);
    if (meta.duration) rows.push(['Duration', fmtDuration(meta.duration)]);
    if (meta.pages) rows.push(['Pages', String(meta.pages)]);
    if (meta.pageSize) rows.push(['Page size', meta.pageSize]);
    if (meta.codec) rows.push(['Codec', meta.codec]);
    if (meta.sampleRate) rows.push(['Sample rate', `${(meta.sampleRate / 1000).toFixed(meta.sampleRate % 1000 ? 1 : 0)} kHz`]);
    if (meta.channels) rows.push(['Channels', meta.channels === 1 ? 'Mono' : meta.channels === 2 ? 'Stereo' : String(meta.channels)]);
    if (meta.bitrate) rows.push(['Bitrate', `${Math.round(meta.bitrate / 1000)} kbps`]);
    return rows;
  }

  // ---------------------------------------------------------------- features

  function can(name) { return Boolean(state.feats[name]); }
  const canEdit = () => ['mkdir', 'upload', 'rename', 'copy', 'move', 'delete'].some(can);
  const canEditText = (entry) => Boolean(entry) && !entry.dir && can('edit') && (entry.kind === 'text' || entry.kind === 'code');

  function applyFeatures(payload) {
    const f = payload?.features;
    if (!f) return;
    if (f.features && typeof f.features === 'object') state.feats = f.features;
    state.auth = Boolean(f.auth);
    state.user = f.user || null;
    state.publicUrl = typeof f.publicUrl === 'string' && f.publicUrl ? f.publicUrl.replace(/\/+$/, '') : '';
    state.shareStore = f.shareStore || '';
    if (f.brand) state.brand = f.brand;
    if (f.disk) state.disk = f.disk;
    state.proxyAuth = Boolean(f.proxy || f.proxyAuth) || (Boolean(f.user) && f.auth === false);
    if (f.user && f.auth && !state.proxyChecked) detectProxyAuth();
    applyBrand();
    updateAccount();
  }

  function detectProxyAuth() {
    state.proxyChecked = true;
    fetch('/_login', { redirect: 'manual', credentials: 'same-origin' }).then((res) => {
      state.proxyAuth = res.type === 'opaqueredirect' || res.status === 302 || res.status === 0;
      updateAccount();
    }).catch(() => { /* keep the password-auth default */ });
  }

  function brandName() {
    return state.brand?.name || 'fileserve';
  }

  function applyBrand() {
    const brand = state.brand || {};
    const name = brand.name || 'fileserve';
    if (el.brandName) el.brandName.textContent = name;
    if (el.brandMark) {
      if (brand.logo) {
        el.brandMark.innerHTML = '<img src="/_app/brand/logo" alt="">';
      } else if (!el.brandMark.querySelector('svg') && !el.brandMark.dataset.default) {
        el.brandMark.dataset.default = '1';
      }
      if (!brand.logo && el.brandMark.dataset.original) {
        el.brandMark.innerHTML = el.brandMark.dataset.original;
      }
    }
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = brand.logo ? '/_app/brand/logo' : '/_app/favicon.svg';
    if (brand.css && !document.querySelector('link[data-brand-css]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/_app/brand/custom.css';
      link.dataset.brandCss = '1';
      document.head.appendChild(link);
    }
    document.title = `${state.path ? state.path.split('/').pop() : (state.data?.root?.name || 'files')} · ${name}`;
  }

  function refreshDisk() {
    if (!state.auth && !state.user) {
      // still public; disk endpoint is safe
    }
    apiFetch('/_api/disk').then((res) => (res.ok ? res.json() : null)).then((data) => {
      if (!data) return;
      state.disk = data;
      updateStatus();
    }).catch(() => {});
  }

  // ---------------------------------------------------------------- playback positions
  // Remembered per browser in localStorage, keyed by served folder + path +
  // size + mtime, so a replaced file starts from the beginning again.

  const POS_KEY = 'fs.positions';
  const POS_MAX = 300;
  const posKey = (entry) => `${state.data?.root?.name || ''}|${entry.path}|${entry.size}|${Math.floor(entry.mtime || 0)}`;

  function readPositions() {
    try { return JSON.parse(localStorage.getItem(POS_KEY)) || {}; } catch { return {}; }
  }

  function getPosition(entry) {
    return readPositions()[posKey(entry)] || null;
  }

  function savePosition(entry, time, duration) {
    const all = readPositions();
    const key = posKey(entry);
    if (!duration || time < 5 || time > duration - 8 || time / duration > 0.97) delete all[key];
    else all[key] = { t: Math.floor(time), d: Math.floor(duration), at: Date.now() };
    const keys = Object.keys(all);
    if (keys.length > POS_MAX) {
      keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - POS_MAX).forEach((k) => delete all[k]);
    }
    store.set(POS_KEY, JSON.stringify(all));
  }

  function clearPosition(entry) {
    const all = readPositions();
    delete all[posKey(entry)];
    store.set(POS_KEY, JSON.stringify(all));
  }

  function applyMediaDefaults(media) {
    const savedVolume = Number(store.get('fs.volume'));
    if (store.get('fs.volume') !== null && Number.isFinite(savedVolume)) {
      media.volume = Math.max(0, Math.min(1, savedVolume));
    }
    media.muted = store.get('fs.muted') === '1';
    media.playbackRate = state.rate || 1;
    media.defaultPlaybackRate = state.rate || 1;
  }

  function rememberVolume(media) {
    store.set('fs.volume', media.volume);
    store.set('fs.muted', media.muted ? '1' : '0');
  }

  // Attach position memory once per media element/track. Safe in both the
  // mini player and the full viewer.
  function trackPlayback(media, entry) {
    const trackKey = posKey(entry);
    if (media._fsTrackKey === trackKey) {
      if (state.lb) state.lb.saveMedia = media._fsSave;
      return media._fsSave;
    }
    media._fsTrackKey = trackKey;

    const saved = getPosition(entry);
    let last = 0;
    const save = () => {
      if (!Number.isFinite(media.duration)) return;
      savePosition(entry, media.currentTime, media.duration);
    };
    if (saved) {
      media.addEventListener('loadedmetadata', () => {
        if (saved.t < media.duration - 8) media.currentTime = saved.t;
      }, { once: true });
      if (state.lb) {
        const tools = $('.lb-tools', el.lb);
        if (tools) {
          tools.insertAdjacentHTML('afterbegin', `<button class="act lb-orig" data-lb="restart" title="Play from the beginning">Resumed at ${fmtDuration(saved.t)} · Start over</button>`);
        }
      }
    }
    media.addEventListener('timeupdate', () => {
      const now = Date.now();
      if (now - last > 2000) { last = now; save(); }
    });
    media.addEventListener('pause', save);
    media.addEventListener('seeked', save);
    media.addEventListener('ended', () => clearPosition(entry));
    ['play', 'pause'].forEach((type) => media.addEventListener(type, () => syncMediaSessionState(media)));
    media._fsSave = save;
    if (state.lb) state.lb.saveMedia = save;
    return save;
  }

  // ---------------------------------------------------------------- meta & api

  const metaCache = new Map();

  function loginRedirect() {
    const next = `${location.pathname}${location.search}`;
    location.replace(`/_login?next=${encodeURIComponent(next)}`);
  }

  async function apiFetch(url, opts = {}) {
    const res = await fetch(url, opts);
    if (res.status === 401) {
      loginRedirect();
      throw new Error('Session expired');
    }
    return res;
  }

  function loadMeta(entry) {
    const key = `${entry.path}|${entry.mtime}`;
    if (metaCache.has(key)) return metaCache.get(key);
    const promise = apiFetch(`/_api/meta?path=${encodeURIComponent(entry.path)}`)
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}));
    metaCache.set(key, promise);
    return promise;
  }

  async function writeAPI(route, body) {
    const res = await apiFetch(`/_api/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fileserve-Token': state.token },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  const metaObserver = new IntersectionObserver((entries) => {
    for (const item of entries) {
      if (!item.isIntersecting) continue;
      const cardEl = item.target;
      metaObserver.unobserve(cardEl);
      const entry = state.list[Number(cardEl.dataset.idx)];
      const badge = cardEl.querySelector('.meta-badge');
      if (!entry || !badge) continue;
      loadMeta(entry).then((meta) => {
        const label = metaLabel(entry.kind, meta);
        if (label) badge.textContent = label;
      });
    }
  }, { root: el.content, rootMargin: '250px' });

  function watchMeta() {
    for (const cardEl of $$('[data-meta-path]:not([data-watched])', el.content)) {
      cardEl.dataset.watched = '1';
      metaObserver.observe(cardEl);
    }
  }

  // ---------------------------------------------------------------- menus

  function closeMenu({ focus = false } = {}) {
    if (!state.menu) return;
    const { node, trigger } = state.menu;
    state.menu = null;
    node.dispatchEvent(new CustomEvent('menu:close'));
    node.remove();
    document.removeEventListener('pointerdown', onMenuOutside, true);
    window.removeEventListener('resize', onMenuResize);
    window.removeEventListener('scroll', onMenuScroll, true);
    if (focus && trigger?.isConnected) trigger.focus();
  }

  function onMenuOutside(event) {
    if (state.menu && !state.menu.node.contains(event.target)) closeMenu();
  }
  function onMenuResize() { closeMenu(); }
  function onMenuScroll(event) {
    if (state.menu && !state.menu.node.contains(event.target)) closeMenu();
  }

  // items: {type:'label'|'sep'|'profile'|'item', label, icon, hint, checked, disabled, danger, onClick}
  function openMenu({ trigger = null, x = null, y = null, align = 'start', label = 'Menu', items = [] }) {
    if (trigger && state.menu?.trigger === trigger) {
      closeMenu({ focus: true });
      return null;
    }
    closeMenu();
    const node = document.createElement('div');
    node.className = 'menu';
    node.tabIndex = -1;
    node.setAttribute('role', 'menu');
    node.setAttribute('aria-label', label);

    for (const item of items) {
      if (item.type === 'label') {
        const head = document.createElement('div');
        head.className = 'menu-label';
        head.textContent = item.label;
        node.appendChild(head);
        continue;
      }
      if (item.type === 'sep') {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        sep.setAttribute('role', 'separator');
        node.appendChild(sep);
        continue;
      }
      if (item.type === 'profile') {
        const head = document.createElement('div');
        head.className = 'menu-profile';
        head.innerHTML = `<span class="menu-avatar">${esc((item.title || '?').trim().charAt(0).toUpperCase())}</span>
          <span class="menu-profile-text"><strong>${esc(item.title)}</strong><span>${esc(item.sub || '')}</span></span>`;
        node.appendChild(head);
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `menu-item${item.danger ? ' danger' : ''}`;
      button.setAttribute('role', item.checked ? 'menuitemradio' : 'menuitem');
      if (item.checked) button.setAttribute('aria-checked', String(Boolean(item.checked())));
      if (item.disabled) button.disabled = true;
      button.innerHTML = `<span class="mi-icon">${item.checked ? (item.checked() ? I.check : '') : (item.icon || '')}</span>
        <span class="mi-text">${esc(item.label)}</span>
        ${item.hint ? `<span class="mi-hint">${esc(item.hint)}</span>` : ''}`;
      button.addEventListener('click', () => {
        if (item.disabled) return;
        const result = item.onClick ? item.onClick() : undefined;
        if (item.checked && result === false) {
          button.setAttribute('aria-checked', String(Boolean(item.checked())));
          const icon = $('.mi-icon', button);
          if (icon) icon.innerHTML = item.checked() ? I.check : '';
          return;
        }
        if (result !== false) closeMenu({ focus: true });
      });
      node.appendChild(button);
    }

    node.addEventListener('keydown', (event) => {
      const focusables = $$('.menu-item:not([disabled])', node);
      const index = focusables.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!focusables.length) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = index < 0 ? (step > 0 ? 0 : focusables.length - 1) : (index + step + focusables.length) % focusables.length;
        focusables[next].focus();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        focusables[event.key === 'Home' ? 0 : focusables.length - 1]?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu({ focus: true });
      } else if (event.key === 'Tab') {
        event.preventDefault();
        closeMenu({ focus: true });
      }
    });

    document.body.appendChild(node);

    // position after measuring
    const margin = 8;
    const rect = node.getBoundingClientRect();
    let left;
    let top;
    if (x != null && y != null) {
      left = x;
      top = y;
    } else if (trigger) {
      const anchor = trigger.getBoundingClientRect();
      left = align === 'end' ? anchor.right - rect.width : anchor.left;
      top = anchor.bottom + 4;
      if (top + rect.height > innerHeight - margin) top = Math.max(margin, anchor.top - rect.height - 4);
    } else {
      left = margin;
      top = margin;
    }
    left = Math.max(margin, Math.min(left, innerWidth - rect.width - margin));
    top = Math.max(margin, Math.min(top, innerHeight - rect.height - margin));
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(top)}px`;

    state.menu = { node, trigger };
    document.addEventListener('pointerdown', onMenuOutside, true);
    window.addEventListener('resize', onMenuResize);
    window.addEventListener('scroll', onMenuScroll, true);

    const first = $('.menu-item:not([disabled])', node);
    (first || node).focus({ preventScroll: true });
    return node;
  }

  // ---------------------------------------------------------------- sorting & filtering

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  const SORTS = {
    name: { label: 'Name', dir: ['A to Z', 'Z to A'] },
    date: { label: 'Date modified', dir: ['Oldest first', 'Newest first'] },
    size: { label: 'Size', dir: ['Smallest first', 'Largest first'] },
    type: { label: 'Type', dir: ['A to Z', 'Z to A'] },
  };

  const KIND_GROUPS = [
    ['dir', 'Folders'], ['image', 'Images'], ['video', 'Videos'], ['audio', 'Audio'],
    ['pdf', 'PDFs'], ['docs', 'Documents'], ['text', 'Text & code'], ['archive', 'Archives'], ['other', 'Other'],
  ];

  const MODIFIED = [
    ['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'],
    ['year', 'This year'], ['lastyear', 'Last year'],
  ];

  const groupOf = (entry) => {
    if (entry.dir) return 'dir';
    const k = entry.kind;
    if (k === 'doc' || k === 'sheet' || k === 'slides') return 'docs';
    if (k === 'code' || k === 'text') return 'text';
    if (['image', 'video', 'audio', 'pdf', 'archive'].includes(k)) return k;
    return 'other';
  };

  function sortEntries(list) {
    const dir = state.desc ? -1 : 1;
    const mixed = state.folders === 'mixed';
    return list.sort((a, b) => {
      if (!mixed && a.dir !== b.dir) return a.dir ? -1 : 1;
      let res = 0;
      if (state.sort === 'name') res = collator.compare(a.name, b.name);
      else if (state.sort === 'date') res = (a.mtime || 0) - (b.mtime || 0);
      else if (state.sort === 'size') res = (a.dir ? 0 : a.size || 0) - (b.dir ? 0 : b.size || 0);
      else if (state.sort === 'type') res = collator.compare(a.dir ? 'folder' : a.kind, b.dir ? 'folder' : b.kind);
      if (!res) res = collator.compare(a.name, b.name);
      return res * dir;
    });
  }

  function modifiedRange() {
    const now = new Date();
    const day = 24 * 60 * 60 * 1000;
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (state.modified === 'today') return [startOfDay, Infinity];
    if (state.modified === '7d') return [startOfDay - 6 * day, Infinity];
    if (state.modified === '30d') return [startOfDay - 29 * day, Infinity];
    if (state.modified === 'year') return [new Date(now.getFullYear(), 0, 1).getTime(), Infinity];
    if (state.modified === 'lastyear') {
      return [new Date(now.getFullYear() - 1, 0, 1).getTime(), new Date(now.getFullYear(), 0, 1).getTime()];
    }
    return null;
  }

  function byModified(list) {
    const range = modifiedRange();
    if (!range) return list;
    return list.filter((entry) => entry.mtime && entry.mtime >= range[0] && entry.mtime < range[1]);
  }

  const byKind = (list) => (state.kinds.size ? list.filter((e) => state.kinds.has(groupOf(e))) : list);

  function currentList() {
    let entries;
    if (state.results) {
      entries = state.results.entries.slice();
    } else {
      entries = (state.data?.entries || []).slice();
      const q = state.q.trim().toLowerCase();
      if (q) entries = entries.filter((e) => e.name.toLowerCase().includes(q));
    }
    return sortEntries(byModified(byKind(entries)));
  }

  const appendOnly = () => state.sort === 'name' && !state.desc && state.folders === 'top'
    && !state.q.trim() && !state.results && !state.kinds.size && !state.modified;

  // ---------------------------------------------------------------- display helpers

  function crumbsFor(path) {
    const out = [{ name: state.data?.root?.name || 'files', path: '' }];
    if (!path) return out;
    let acc = '';
    for (const part of path.split('/')) {
      acc = acc ? `${acc}/${part}` : part;
      out.push({ name: part, path: acc });
    }
    return out;
  }

  function folderEntry() {
    const name = state.path ? state.path.split('/').pop() : (state.data?.root?.name || 'files');
    return {
      name,
      path: state.path,
      dir: true,
      kind: 'dir',
      size: null,
      mtime: null,
      created: null,
      items: state.data ? state.data.total : null,
    };
  }

  function selectedEntries() {
    return state.list.filter((entry) => state.selection.has(entry.path));
  }

  function sortLabelText() {
    return SORTS[state.sort]?.label || 'Name';
  }

  function typeChipLabel() {
    if (!state.kinds.size) return 'Type';
    if (state.kinds.size === 1) {
      const group = KIND_GROUPS.find(([key]) => state.kinds.has(key));
      return group ? group[1] : 'Type';
    }
    return `${state.kinds.size} types`;
  }

  function modifiedChipLabel() {
    const row = MODIFIED.find(([key]) => key === state.modified);
    return row ? row[1] : 'Modified';
  }

  function chipsHtml() {
    const typeActive = state.kinds.size > 0;
    const modActive = Boolean(state.modified);
    const caret = `<span class="chip-caret">${I.chevronDown}</span>`;
    return `
      <div class="chip${typeActive ? ' active' : ''}">
        <button type="button" class="chip-main" data-chip="type" aria-haspopup="menu" aria-label="Filter by type">
          ${typeActive ? `<span class="chip-check">${I.check}</span>` : ''}
          <span>${esc(typeChipLabel())}</span>${typeActive ? '' : caret}
        </button>
        ${typeActive ? `<button type="button" class="chip-x" data-chip-clear="type" aria-label="Clear type filter">${I.x}</button>` : ''}
      </div>
      <div class="chip${modActive ? ' active' : ''}">
        <button type="button" class="chip-main" data-chip="modified" aria-haspopup="menu" aria-label="Filter by modified date">
          ${modActive ? `<span class="chip-check">${I.check}</span>` : ''}
          <span>${esc(modifiedChipLabel())}</span>${modActive ? '' : caret}
        </button>
        ${modActive ? `<button type="button" class="chip-x" data-chip-clear="modified" aria-label="Clear modified filter">${I.x}</button>` : ''}
      </div>`;
  }

  function selBarHtml() {
    const count = state.selection.size;
    const one = count === 1;
    const actions = [];
    actions.push(`<button type="button" class="sel-act" data-sel="download" aria-label="Download">${I.download}<span>Download</span></button>`);
    if (can('share')) {
      actions.push(`<button type="button" class="sel-act" data-sel="share" aria-label="Share" ${one ? '' : 'disabled title="Select one item to share"'}>${I.share}<span>Share</span></button>`);
    }
    if (can('move')) actions.push(`<button type="button" class="sel-act" data-sel="move" aria-label="Move">${I.move}<span>Move</span></button>`);
    if (can('delete')) actions.push(`<button type="button" class="sel-act" data-sel="delete" aria-label="Delete">${I.trash}<span>Delete</span></button>`);
    actions.push(`<button type="button" class="sel-act" data-sel="copy" aria-label="Copy link">${I.link}<span>Copy link</span></button>`);
    actions.push(`<button type="button" class="sel-act icon-only" data-sel="more" aria-haspopup="menu" aria-label="More actions">${I.moreVert}</button>`);
    return `<button type="button" class="sel-clear" data-sel="clear" aria-label="Clear selection">${I.x}</button>
      <span class="sel-count">${count} selected</span>
      <div class="sel-actions">${actions.join('')}</div>`;
  }

  function updateChrome() {
    const data = state.data;
    const rootName = data?.root?.name || 'files';
    const crumbs = data?.crumbs || crumbsFor(state.path);
    if (crumbs[0]) crumbs[0] = { ...crumbs[0], name: rootName };

    el.crumbs.innerHTML = crumbs.map((crumb, index) => {
      const last = index === crumbs.length - 1;
      const sep = index ? `<span class="crumb-sep">${I.chevron}</span>` : '';
      if (last) {
        return `${sep}<span class="crumb current" title="${esc(crumb.name)}">${esc(crumb.name)}</span>
          <button type="button" class="crumb-more" id="crumbMenu" aria-label="Actions for this folder" aria-haspopup="menu">${I.chevronDown}</button>`;
      }
      return `${sep}<a class="crumb" href="${dirUrl(crumb.path)}" data-crumb="${esc(crumb.path)}" title="${esc(crumb.name)}">${esc(crumb.name)}</a>`;
    }).join('');
    el.crumbs.scrollLeft = el.crumbs.scrollWidth;

    const pageName = state.path ? state.path.split('/').pop() : rootName;
    el.title.textContent = state.loading && !data ? 'Loading…' : pageName;
    document.title = `${pageName} · ${brandName()}`;

    let sub = '';
    if (state.error) sub = 'Could not load this folder';
    else if (state.loading) sub = 'Loading…';
    else if (state.results) {
      const n = state.results.entries.length;
      sub = `${n} ${n === 1 ? 'match' : 'matches'} for “${state.results.query}” · scanned ${state.results.scanned} items in ${state.results.ms} ms${state.results.truncated ? ' · partial' : ''}`;
    } else if (data) {
      const t = data.totals;
      const parts = [];
      if (t.files) parts.push(`${t.files} ${t.files === 1 ? 'file' : 'files'}`);
      if (t.dirs) parts.push(`${t.dirs} ${t.dirs === 1 ? 'folder' : 'folders'}`);
      const size = loadedSize();
      if (size && !state.loadingMore) parts.push(fmtSize(size));
      if (!parts.length) parts.push('empty folder');
      if (state.loadingMore) parts.push(`loading ${data.entries.length} of ${data.total}…`);
      sub = parts.join(' · ');
      const filtered = state.q.trim() || state.kinds.size || state.modified;
      if (filtered) sub += ` · ${state.list.length} shown`;
    }
    el.subtitle.textContent = sub;

    $$('#viewSeg button').forEach((btn) => {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    el.newBtn.hidden = !(can('mkdir') || can('upload') || can('edit'));
    el.sortPill.hidden = state.selection.size > 0;
    el.chipRow.hidden = state.selection.size > 0;
    el.selBar.hidden = state.selection.size === 0;
    const chipHtml = chipsHtml();
    if (el.chipRow.innerHTML !== chipHtml) el.chipRow.innerHTML = chipHtml;
    el.sortLabel.textContent = sortLabelText();    el.sortArrow.innerHTML = state.desc ? I.arrowDown : I.arrowUp;
    el.sortPill.setAttribute('aria-label', `Sorted by ${sortLabelText()}, ${state.desc ? 'descending' : 'ascending'}`);
    el.sortPill.title = `${sortLabelText()} · ${state.desc ? 'descending' : 'ascending'}`;
    if (state.selection.size) el.selBar.innerHTML = selBarHtml();

    el.stopBtn.hidden = !can('stop') && !can('wipe');
    el.accountBtn.hidden = !state.auth;
    el.detailsBtn.classList.toggle('active', detailsVisible());
    el.detailsBtn.setAttribute('aria-pressed', String(detailsVisible()));

    renderNotice();
    updateStatus();
  }

  function renderNotice() {
    const q = state.q.trim();
    if (state.results) {
      const n = state.results.entries.length;
      el.searchNotice.hidden = false;
      el.searchNotice.innerHTML = `<span>Deep search under <strong>/${esc(state.results.path || '')}</strong> · <strong>${n}</strong> ${n === 1 ? 'match' : 'matches'} for “${esc(state.results.query)}”</span><button class="btn ghost" data-clear>Clear</button>`;
    } else if (q) {
      el.searchNotice.hidden = false;
      el.searchNotice.innerHTML = `<span><strong>${state.list.length}</strong> ${state.list.length === 1 ? 'match' : 'matches'} for “${esc(q)}” in this folder — press <kbd>Enter</kbd> to search everywhere</span><button class="btn ghost" data-clear>Clear</button>`;
    } else {
      el.searchNotice.hidden = true;
      el.searchNotice.innerHTML = '';
    }
  }

  function syncLayoutVars() {
    const topbar = $('.topbar');
    const statusbar = $('.statusbar');
    const root = document.documentElement;
    if (topbar) root.style.setProperty('--topbar-h', `${topbar.getBoundingClientRect().height}px`);
    if (statusbar) root.style.setProperty('--statusbar-h', `${statusbar.getBoundingClientRect().height}px`);
  }

  function updateStatus() {
    if (state.stopped) return;
    if (state.error) {
      el.statusDot.classList.add('off');
      el.statusMain.textContent = 'Folder not available';
    } else if (state.results) {
      el.statusDot.classList.remove('off');
      el.statusMain.textContent = `${state.results.entries.length} search results · ${state.results.scanned} items scanned`;
    } else if (state.data) {
      el.statusDot.classList.remove('off');
      const t = state.data.totals;
      el.statusMain.textContent = state.loadingMore
        ? `Loading ${state.data.entries.length} of ${state.data.total} items…`
        : `${t.files} files · ${fmtSize(loadedSize())}`;
    } else {
      el.statusDot.classList.add('off');
      el.statusMain.textContent = 'Connecting…';
    }

    if (state.data?.features) {
      const f = state.data.features;
      const upd = f.update
        ? `<a class="update-link" href="${esc(f.update.url)}" target="_blank" rel="noopener" title="See what's new">Update available · v${esc(f.update.latest)}</a>`
        : '';
      const repo = f.repo
        ? `<a class="repo-link" href="${esc(f.repo)}" target="_blank" rel="noopener" title="fileserve on GitHub">${I.github}<span>GitHub</span></a>`
        : '';
      const disk = state.disk && Number.isFinite(state.disk.free) && Number.isFinite(state.disk.total)
        ? `<span class="disk-info">${fmtSize(state.disk.free)} free of ${fmtSize(state.disk.total)}</span>` : '';
      const html = `${upd}${disk}<span class="engine">thumbs: ${esc(f.engine)} · fileserve v${esc(f.version)}</span>${repo}`;
      if (el.statusRight.innerHTML !== html) el.statusRight.innerHTML = html;
    }
  }

  function loadedSize() {
    return (state.data?.entries || []).reduce((sum, e) => sum + (e.dir ? 0 : e.size || 0), 0);
  }

  function updateAccount() {
    el.accountBtn.hidden = !(state.auth || state.user);
    el.accountInitial.textContent = state.user ? state.user.trim().charAt(0).toUpperCase() : '•';
    el.accountBtn.title = state.user ? `Signed in as ${state.user}` : 'Account';
  }

  // ---------------------------------------------------------------- cards & rows

  function watchBar(entry) {
    if (entry.dir || (entry.kind !== 'video' && entry.kind !== 'audio')) return '';
    const pos = getPosition(entry);
    if (!pos || !pos.d) return '';
    const pct = Math.min(100, Math.max(2, (pos.t / pos.d) * 100));
    return `<span class="watch-bar" title="Stopped at ${fmtDuration(pos.t)}"><span style="width:${pct.toFixed(1)}%"></span></span>`;
  }

  function refreshWatchBars(entries) {
    const paths = new Set(entries.map((e) => e.path));
    for (const cardEl of $$('[data-idx]', el.content)) {
      const entry = state.list[Number(cardEl.dataset.idx)];
      if (!entry || !paths.has(entry.path)) continue;
      const thumb = cardEl.querySelector('.thumb');
      if (!thumb) continue;
      thumb.querySelector('.watch-bar')?.remove();
      thumb.insertAdjacentHTML('beforeend', watchBar(entry));
    }
  }

  function card(entry, index) {
    const kind = entry.dir ? 'dir' : entry.kind;
    const hasThumb = entry.thumb && !entry.dir;
    const selected = state.selection.has(entry.path);
    const reveal = state.results
      ? `<button type="button" class="card-path" data-reveal="${esc(entry.parent)}" title="/${esc(entry.parent)}">${I.folder}<span>/${esc(entry.parent || '')}</span></button>`
      : '';
    return `<div class="card k-${kind}${selected ? ' selected' : ''}" data-idx="${index}" role="button" tabindex="0"
        aria-label="${esc(entry.name)}, ${esc(kindLabel(entry))}" aria-pressed="${selected}"
        ${entry.dir ? '' : `data-meta-path="${esc(entry.path)}" data-meta-kind="${esc(entry.kind)}"`}>
      <div class="card-head">
        <span class="lead">
          <span class="type-ic" aria-hidden="true">${glyph(kind)}</span>
          <button type="button" class="check" data-act="toggle" tabindex="-1" aria-label="Select ${esc(entry.name)}" aria-pressed="${selected}">${I.check}</button>
        </span>
        <span class="cname" title="${esc(entry.name)}">${esc(entry.name)}</span>
        <button type="button" class="icon-btn sm card-more" data-act="menu" aria-label="More actions for ${esc(entry.name)}" aria-haspopup="menu">${I.moreVert}</button>
      </div>
      <div class="thumb ${entry.dir ? 'folder' : ''} ${hasThumb ? 'has-thumb' : ''} ${entry.kind === 'pdf' ? 'doc' : ''}">
        <div class="glyph">${glyph(kind)}</div>
        ${hasThumb && entry.kind === 'pdf' ? `<img class="thumbimg blur" loading="lazy" decoding="async" src="${thumbUrl(entry)}" alt="" aria-hidden="true">` : ''}
        ${hasThumb ? `<img class="thumbimg ${entry.kind === 'pdf' ? 'doc' : ''} ${isSvg(entry) ? 'vector' : ''}" loading="lazy" decoding="async" src="${thumbUrl(entry)}" alt="">` : ''}
        ${hasThumb || entry.dir ? '' : `<img class="sys" src="/_api/icon?kind=${kind}" alt="" onerror="this.remove()">`}
        ${entry.dir ? '' : '<span class="meta-badge"></span>'}
        ${watchBar(entry)}
      </div>
      ${reveal}
    </div>`;
  }

  function row(entry, index) {
    const kind = entry.dir ? 'dir' : entry.kind;
    const hasThumb = entry.thumb && !entry.dir;
    const selected = state.selection.has(entry.path);
    return `<div class="row k-${kind}${selected ? ' selected' : ''}" data-idx="${index}" role="button" tabindex="0"
        aria-label="${esc(entry.name)}, ${esc(kindLabel(entry))}" aria-pressed="${selected}">
      <span class="row-lead">
        <span class="row-ic ${hasThumb ? 'has-thumb' : ''}">${glyph(kind)}${hasThumb
          ? `<img class="thumbimg" loading="lazy" decoding="async" src="${thumbUrl(entry)}" alt="">`
          : `<img class="sys" src="/_api/icon?kind=${kind}" alt="" onerror="this.remove()">`}</span>
        <button type="button" class="check" data-act="toggle" tabindex="-1" aria-label="Select ${esc(entry.name)}" aria-pressed="${selected}">${I.check}</button>
      </span>
      <span class="rname"><span>${esc(entry.name)}</span>${state.results
        ? `<button type="button" class="card-path inline" data-reveal="${esc(entry.parent)}" title="/${esc(entry.parent)}">${I.folder}<span>/${esc(entry.parent || '')}</span></button>` : ''}</span>
      <span class="rkind">${esc(entry.dir ? 'Folder' : (entry.ext || entry.kind))}</span>
      <span class="rsize">${entry.dir ? '—' : fmtSize(entry.size)}</span>
      <span class="rdate" title="${esc(fmtDateFull(entry.mtime))}">${fmtDate(entry.mtime)}</span>
      <span class="racts"><button type="button" class="icon-btn sm" data-act="menu" aria-label="More actions for ${esc(entry.name)}" aria-haspopup="menu">${I.moreVert}</button></span>
    </div>`;
  }

  function skeletonView() {
    const cards = Array.from({ length: 8 }, () => (
      '<div class="sk-card"><div class="sk-head"><span class="sk-line short"></span></div><div class="sk-thumb"></div></div>'
    )).join('');
    return `<div class="skeleton">${cards}</div>`;
  }

  function emptyBlock(icon, title, text, withClear) {
    return `<div class="empty">
      <div class="empty-ic">${icon}</div>
      <h2>${title}</h2>
      <p>${text}</p>
      ${withClear ? '<button class="btn tonal" data-clear>Clear filters</button>' : ''}
    </div>`;
  }

  function errorView() {
    return `<div class="error">
      <div class="error-ic">${I.warning}</div>
      <h2>Could not open this folder</h2>
      <p>${esc(state.error)}</p>
      <button class="btn tonal" data-retry>Try again</button>
    </div>`;
  }

  function bodyView() {
    if (!state.list.length) {
      if (state.results) return emptyBlock(I.warning, 'No matches anywhere', `Nothing under this folder matched “${esc(state.results.query)}”.`, true);
      if ((state.kinds.size || state.modified) && !state.q.trim()) return emptyBlock(I.warning, 'Nothing matches these filters', 'No files in this folder match the type or date filter.', true);
      if (state.q.trim()) return emptyBlock(I.warning, 'No matches here', `Nothing in this folder matches “${esc(state.q.trim())}”. Press Enter to search subfolders too.`, true);
      if (state.loadingMore) return '<div class="more">Loading…</div>';
      return emptyBlock(I.folder, 'This folder is empty', 'Put some files in this folder to see them here.', false);
    }

    const items = itemsHtml(0, state.shown);
    const body = state.view === 'list'
      ? `<div class="rows" id="items">
        <div class="row-head"><span></span><span>Name</span><span class="rkind">Type</span><span class="rsize">Size</span><span class="rdate">Modified</span><span></span></div>
        ${items}
      </div>`
      : `<div class="grid" id="items">${items}</div>`;
    return `${body}<div class="more" id="more">${moreLabel()}</div>`;
  }

  function itemsHtml(from, to) {
    const draw = state.view === 'list' ? row : card;
    let html = '';
    for (let i = from; i < Math.min(to, state.list.length); i += 1) html += draw(state.list[i], i);
    return html;
  }

  function moreLabel() {
    if (state.shown < state.list.length) return `Showing ${state.shown} of ${state.list.length}…`;
    if (state.loadingMore) return `Loading ${state.data.entries.length} of ${state.data.total}…`;
    return '';
  }

  const moreObserver = new IntersectionObserver((items) => {
    if (items.some((item) => item.isIntersecting)) showMore();
  }, { root: el.content, rootMargin: '800px' });

  function showMore() {
    const box = $('#items', el.content);
    if (!box || state.shown >= state.list.length) return;
    const from = state.shown;
    state.shown = Math.min(state.list.length, state.shown + CHUNK);
    box.insertAdjacentHTML('beforeend', itemsHtml(from, state.shown));
    const more = $('#more', el.content);
    if (more) more.textContent = moreLabel();
    watchMeta();
    syncSelectionDom();
    requestAnimationFrame(nudgeMore);
  }

  function nudgeMore() {
    const more = $('#more', el.content);
    if (!more || state.shown >= state.list.length) return;
    const box = el.content.getBoundingClientRect();
    if (more.getBoundingClientRect().top < box.bottom + 800) showMore();
  }

  function pruneSelection() {
    const valid = new Set(state.list.map((entry) => entry.path));
    for (const path of [...state.selection]) {
      if (!valid.has(path)) state.selection.delete(path);
    }
    if (state.anchor && !valid.has(state.anchor)) state.anchor = null;
    if (!state.selection.size) state.touchSelect = false;
  }

  function render(opts = {}) {
    moreObserver.disconnect();
    updateChrome();
    if (state.stopped) return;

    const top = el.content.scrollTop;
    if (state.loading) {
      state.list = [];
      el.content.innerHTML = skeletonView();
      el.content.scrollTop = 0;
      updateDetails();
      return;
    }
    if (state.error) {
      state.list = [];
      el.content.innerHTML = errorView();
      el.content.scrollTop = 0;
      updateDetails();
      return;
    }

    const keep = opts.keepShown ? state.shown : 0;
    state.list = currentList();
    pruneSelection();
    state.shown = Math.min(state.list.length, Math.max(CHUNK, keep));
    el.content.innerHTML = bodyView();
    el.content.scrollTop = top;
    updateChrome();
    watchMeta();
    syncSelectionDom();
    updateDetails();
    const more = $('#more', el.content);
    if (more) moreObserver.observe(more);
  }

  // ---------------------------------------------------------------- data loads

  async function load(rel, { push = true, keepQuery = false, keepScroll = false, keepSelection = false } = {}) {
    const clean = String(rel || '').replace(/^\/+|\/+$/g, '');
    const currentScroll = el.content.scrollTop;
    const targetScroll = keepScroll ? currentScroll : (state.scrollPositions.get(clean) || 0);
    if (state.path) state.scrollPositions.set(state.path, currentScroll);
    metaCache.clear();
    state.folderStats.clear();
    state.path = clean;
    if (!keepQuery) {
      state.results = null;
      state.q = '';
      el.q.value = '';
    }
    state.loading = true;
    state.error = null;
    if (!keepSelection) { state.selection.clear(); state.touchSelect = false; }
    render();

    state.loadCtl?.abort();
    const ctl = new AbortController();
    state.loadCtl = ctl;
    state.loadingMore = false;

    try {
      state.data = await fetchPage(clean, 0, PAGE_FIRST, ctl.signal);
      applyFeatures(state.data);
      state.error = null;
    } catch (err) {
      if (err.name === 'AbortError') return;
      state.data = null;
      state.error = err.message;
    }
    if (ctl.signal.aborted) return;
    state.loading = false;
    state.loadingMore = state.data?.nextOffset != null;

    render();
    if (state.loadingMore) loadRest(clean, ctl);
    if (!state.disk) refreshDisk();
    requestAnimationFrame(() => { el.content.scrollTop = targetScroll; });

    if (push) {
      const url = dirUrl(clean);
      if (url !== location.pathname) history.pushState({ path: clean }, '', url);
    }
  }

  async function fetchPage(path, offset, limit, signal) {
    const params = new URLSearchParams({ path, offset: String(offset), limit: String(limit) });
    const res = await apiFetch(`/_api/list?${params}`, { signal });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    return res.json();
  }

  async function loadRest(path, ctl) {
    let next = state.data.nextOffset;
    while (next != null) {
      let page;
      try {
        page = await fetchPage(path, next, PAGE_REST, ctl.signal);
      } catch (err) {
        if (err.name !== 'AbortError') toast(`Could not load the rest of this folder: ${err.message}`, 'err');
        break;
      }
      if (ctl.signal.aborted || state.loadCtl !== ctl) return;
      state.data.entries.push(...page.entries);
      state.data.total = page.total;
      state.data.totals = page.totals;
      next = page.nextOffset;
      if (next == null) break;
      if (appendOnly()) {
        state.list = currentList();
        updateChrome();
        const more = $('#more', el.content);
        if (more) { more.textContent = moreLabel(); nudgeMore(); } else render({ keepShown: true });
      } else {
        updateChrome();
      }
    }
    if (state.loadCtl !== ctl) return;
    state.loadingMore = false;
    render({ keepShown: true });
  }

  async function deepSearch({ silent = false, keepScroll = false } = {}) {
    const q = el.q.value.trim();
    if (q.length < 2) {
      if (!silent) toast('Type at least 2 characters to search everywhere', 'warn');
      return;
    }
    const scroll = keepScroll ? el.content.scrollTop : 0;
    if (!silent) {
      el.searchNotice.hidden = false;
      el.searchNotice.innerHTML = '<span>Searching subfolders…</span>';
    }
    try {
      const res = await apiFetch(`/_api/search?q=${encodeURIComponent(q)}&path=${encodeURIComponent(state.path)}`);
      if (!res.ok) throw new Error('Search failed');
      const payload = await res.json();
      state.results = payload;
      state.q = q;
      applyFeatures(payload);
      metaCache.clear();
      state.selection.clear();
      state.touchSelect = false;
      render();
      requestAnimationFrame(() => { el.content.scrollTop = scroll; });
    } catch (err) {
      toast(err.message, 'err');
      renderNotice();
    }
  }

  function clearFilters() {
    state.kinds.clear();
    state.modified = '';
    state.q = '';
    state.results = null;
    el.q.value = '';
    state.selection.clear();
    state.touchSelect = false;
    render();
  }

  function openEntry(entry) {
    state.openedAt = Date.now();
    closeDetailsSheet();
    if (entry.dir) {
      load(entry.path);
      return;
    }
    if (entry.view && entry.kind === 'audio') {
      openAudioMini(entry);
      return;
    }
    if (entry.view && entry.kind === 'video') {
      if (state.mini) closeMini();
      openLightbox(entry);
      return;
    }
    if (entry.view) {
      openLightbox(entry);
      return;
    }
    window.open(rawUrl(entry.path), '_blank', 'noopener');
  }

  // ---------------------------------------------------------------- selection

  function selectOnly(path) {
    state.selection.clear();
    state.selection.add(path);
    state.anchor = path;
    afterSelectionChange();
  }

  function toggleSelect(entry) {
    if (state.selection.has(entry.path)) state.selection.delete(entry.path);
    else state.selection.add(entry.path);
    state.anchor = entry.path;
    if (!state.selection.size) state.touchSelect = false;
    afterSelectionChange();
  }

  function rangeSelect(entry) {
    const index = state.list.indexOf(entry);
    const anchorIndex = state.list.findIndex((item) => item.path === state.anchor);
    const from = anchorIndex < 0 ? index : anchorIndex;
    const [start, end] = from <= index ? [from, index] : [index, from];
    for (let i = start; i <= end; i += 1) state.selection.add(state.list[i].path);
    afterSelectionChange();
  }

  function selectAll() {
    for (const entry of state.list) state.selection.add(entry.path);
    afterSelectionChange();
  }

  function clearSelection() {
    if (!state.selection.size && !state.touchSelect) return;
    state.selection.clear();
    state.touchSelect = false;
    afterSelectionChange();
  }

  function afterSelectionChange() {
    syncSelectionDom();
    updateChrome();
    updateDetails();
  }

  function syncSelectionDom() {
    el.content.classList.toggle('has-selection', state.selection.size > 0);
    for (const node of $$('[data-idx]', el.content)) {
      const entry = state.list[Number(node.dataset.idx)];
      if (!entry) continue;
      const selected = state.selection.has(entry.path);
      node.classList.toggle('selected', selected);
      node.setAttribute('aria-pressed', String(selected));
      node.querySelector('[data-act="toggle"]')?.setAttribute('aria-pressed', String(selected));
    }
  }

  // ---------------------------------------------------------------- details panel

  const detailsVisible = () => (isPhone() ? state.detailsSheet : state.details);

  function toggleDetails() {
    if (detailsVisible()) closeDetails();
    else openDetails();
  }

  function openDetails() {
    if (isPhone()) {
      if (state.detailsSheet) return;
      state.detailsSheet = true;
      el.details.hidden = false;
      el.sheetScrim.hidden = false;
      document.body.classList.add('sheet-open');
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => el.details.classList.add('open'));
      state.detailsId = pushOverlayEntry();
      el.detailsBtn.classList.add('active');
      el.detailsBtn.setAttribute('aria-pressed', 'true');
      renderDetails();
      setTimeout(() => $('[data-details="close"]', el.details)?.focus({ preventScroll: true }), 60);
      return;
    }
    state.details = true;
    store.set('fs.details', '1');
    el.details.hidden = false;
    el.detailsBtn.classList.add('active');
    el.detailsBtn.setAttribute('aria-pressed', 'true');
    renderDetails();
  }

  function closeDetails({ fromPop = false } = {}) {
    if (isPhone()) {
      if (!state.detailsSheet) return;
      state.detailsSheet = false;
      el.details.classList.remove('open');
      el.details.style.transform = '';
      el.sheetScrim.hidden = true;
      document.body.classList.remove('sheet-open');
      document.body.style.overflow = state.lb ? 'hidden' : '';
      el.detailsBtn.classList.remove('active');
      el.detailsBtn.setAttribute('aria-pressed', 'false');
      const id = state.detailsId;
      state.detailsId = null;
      if (!fromPop) consumeOverlay(id);
      setTimeout(() => { if (!state.detailsSheet) el.details.hidden = true; }, 220);
      return;
    }
    if (!state.details) return;
    state.details = false;
    store.set('fs.details', '0');
    el.details.hidden = true;
    el.detailsBtn.classList.remove('active');
    el.detailsBtn.setAttribute('aria-pressed', 'false');
  }

  function closeDetailsSheet() {
    if (isPhone() && state.detailsSheet) closeDetails();
  }

  async function folderParentInfo(path) {
    const parent = path.includes('/') ? path.split('/').slice(0, -1).join('/') : '';
    const name = path.split('/').pop();
    try {
      const data = await fetchPage(parent, 0, 1000);
      return data.entries.find((item) => item.name === name) || null;
    } catch {
      return null;
    }
  }

  async function folderSummary(entry) {
    if (state.path === entry.path && state.data) {
      const files = state.data.entries.filter((e) => !e.dir);
      const summary = {
        files: files.length,
        dirs: state.data.totals.dirs || 0,
        size: files.reduce((sum, e) => sum + (e.size || 0), 0),
        total: state.data.total,
        partial: state.loadingMore,
        mtime: null,
        created: null,
      };
      if (state.path) {
        const parent = await folderParentInfo(state.path);
        if (parent) { summary.mtime = parent.mtime; summary.created = parent.created; }
      }
      return summary;
    }
    const key = entry.path;
    if (state.folderStats.has(key)) return state.folderStats.get(key);
    const promise = (async () => {
      let offset = 0;
      let files = 0;
      let dirs = 0;
      let size = 0;
      let total = null;
      for (let page = 0; page < 10; page += 1) {
        const data = await fetchPage(entry.path, offset, 1000);
        total = data.total;
        for (const item of data.entries) {
          if (item.dir) dirs += 1;
          else { files += 1; size += item.size || 0; }
        }
        offset = data.nextOffset;
        if (offset == null) break;
      }
      return { files, dirs, size, total, partial: offset != null };
    })().catch(() => null);
    state.folderStats.set(key, promise);
    return promise;
  }

  function infoRow(key, value) {
    return `<div class="info-row"><span class="info-k">${esc(key)}</span><span class="info-v">${esc(value)}</span></div>`;
  }

  function appendMediaRows(box, entry, alive) {
    loadMeta(entry).then((meta) => {
      if (!alive()) return;
      for (const [key, value] of metaRows(entry.kind, meta)) {
        box.insertAdjacentHTML('beforeend', infoRow(key, value));
      }
    });
  }

  function locationRow(entry) {
    const parent = entry.dir
      ? (entry.path ? entry.path.split('/').slice(0, -1).join('/') : null)
      : (entry.path.includes('/') ? entry.path.split('/').slice(0, -1).join('/') : '');
    if (parent === null) return '';
    const name = parent ? parent.split('/').pop() : (state.data?.root?.name || 'files');
    return `<div class="info-row"><span class="info-k">Location</span><span class="info-v">
      <button type="button" class="loc-chip" data-loc="${esc(parent)}" title="Open /${esc(parent)}">${I.folder}<span>${esc(name)}</span></button>
    </span></div>`;
  }

  function renderDetails() {
    if (!detailsVisible()) return;
    const entries = selectedEntries();
    const token = ++state.detailsToken;
    const alive = () => token === state.detailsToken && detailsVisible();

    if (!entries.length && state.selection.size && !state.list.length) return;
    if (!entries.length && !state.data && state.loading) {
      el.details.innerHTML = '<div class="details-scroll"><div class="details-loading">Loading…</div></div>';
      return;
    }

    if (!entries.length) {
      const folder = folderEntry();
      el.details.innerHTML = `
        <div class="sheet-grab" aria-hidden="true"><span></span></div>
        <div class="details-scroll">
        <div class="details-head">
          <span class="type-ic k-dir">${glyph('dir')}</span>
          <span class="details-name" title="${esc(folder.name)}">${esc(folder.name)}</span>
          <button type="button" class="icon-btn" data-details="close" aria-label="Close details">${I.x}</button>
        </div>
        <div class="details-preview folder k-dir"><span class="details-glyph">${glyph('dir')}</span></div>
        <button type="button" class="dsec-head" data-dsec aria-expanded="true">Details <span class="dsec-arrow">${I.chevronDown}</span></button>
        <div class="dsec-body" id="detailsBody">
          <div class="info-grid" id="detailsInfo">
            ${infoRow('Type', 'Folder')}
            ${infoRow('Size', 'Calculating…')}
            ${locationRow(folder)}
            ${infoRow('Modified', '—')}
            ${infoRow('Created', '—')}
          </div>
          <div class="details-media" id="detailsMedia"></div>
        </div>
        </div>
        <div class="details-footer"><div class="details-actions">
          <button type="button" class="btn tonal" data-details="download">${I.download}<span>Download</span></button>
          ${can('share') && folder.path ? `<button type="button" class="btn" data-details="share">${I.share}<span>Share link</span></button>` : ''}
        </div></div>`;

      folderSummary(folder).then((summary) => {
        if (!alive() || !summary) return;
        const row = $$('#detailsInfo .info-row')[1];
        if (row) row.querySelector('.info-v').textContent = `${summary.total ?? (summary.files + summary.dirs)} ${(summary.total ?? 0) === 1 ? 'item' : 'items'} · ${fmtSize(summary.size)}${summary.partial ? '+' : ''}`;
        const modified = $$('#detailsInfo .info-row')[3];
        const created = $$('#detailsInfo .info-row')[4];
        if (modified) modified.querySelector('.info-v').textContent = fmtDateFull(summary.mtime);
        if (created) created.querySelector('.info-v').textContent = fmtDateFull(summary.created);
      });
      return;
    }

    if (entries.length > 1) {
      const files = entries.filter((entry) => !entry.dir);
      const folders = entries.length - files.length;
      const size = files.reduce((sum, entry) => sum + (entry.size || 0), 0);
      const types = `${folders ? `${folders} folder${folders === 1 ? '' : 's'}` : ''}${folders && files.length ? ', ' : ''}${files.length ? `${files.length} file${files.length === 1 ? '' : 's'}` : ''}`;
      el.details.innerHTML = `
        <div class="sheet-grab" aria-hidden="true"><span></span></div>
        <div class="details-scroll">
        <div class="details-head">
          <span class="type-ic k-image">${I.check}</span>
          <span class="details-name">${entries.length} selected</span>
          <button type="button" class="icon-btn" data-details="close" aria-label="Close details">${I.x}</button>
        </div>
        <div class="details-preview multi"><span class="details-glyph">${I.check}</span></div>
        <button type="button" class="dsec-head" data-dsec aria-expanded="true">Details <span class="dsec-arrow">${I.chevronDown}</span></button>
        <div class="dsec-body" id="detailsBody">
          <div class="info-grid">
            ${infoRow('Items', types)}
            ${infoRow('Size', fmtSize(size))}
          </div>
          <div class="details-names">${entries.slice(0, 30).map((entry) => `<span>${esc(entry.name)}</span>`).join('')}</div>
        </div>
        </div>`;
      return;
    }

    const entry = entries[0];
    const kind = entry.dir ? 'dir' : entry.kind;
    const preview = entry.dir
      ? `<div class="details-preview folder k-dir"><span class="details-glyph">${glyph('dir')}</span></div>`
      : entry.thumb
        ? `<div class="details-preview has-thumb"><img src="${thumbUrl(entry)}" alt="" loading="lazy"></div>`
        : `<div class="details-preview k-${kind}"><span class="details-glyph">${glyph(kind)}</span></div>`;

    el.details.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"><span></span></div>
      <div class="details-scroll">
      <div class="details-head">
        <span class="type-ic k-${kind}">${glyph(kind)}</span>
        <span class="details-name" title="${esc(entry.name)}">${esc(entry.name)}</span>
        <button type="button" class="icon-btn" data-details="close" aria-label="Close details">${I.x}</button>
      </div>
      ${preview}
      <button type="button" class="dsec-head" data-dsec aria-expanded="true">Details <span class="dsec-arrow">${I.chevronDown}</span></button>
      <div class="dsec-body" id="detailsBody">
        <div class="info-grid" id="detailsInfo">
          ${infoRow('Type', entry.mime || kindLabel(entry))}
          ${infoRow('Size', entry.dir ? 'Calculating…' : fmtSize(entry.size))}
          ${locationRow(entry)}
          ${infoRow('Modified', fmtDateFull(entry.mtime))}
          ${infoRow('Created', fmtDateFull(entry.created))}
        </div>
        <div class="details-media" id="detailsMedia"></div>
      </div>
      </div>
      <div class="details-footer">
        <div class="details-actions">
          ${entry.dir ? '' : `<button type="button" class="btn tonal" data-details="download">${I.download}<span>Download</span></button>`}
          <button type="button" class="btn" data-details="copy">${I.link}<span>Copy link</span></button>
          ${can('share') ? `<button type="button" class="btn" data-details="share">${I.share}<span>Share link</span></button>` : ''}
        </div>
      </div>`;

    if (entry.dir) {
      folderSummary(entry).then((summary) => {
        if (!alive() || !summary) return;
        const row = $$('#detailsInfo .info-row')[1];
        if (row) row.querySelector('.info-v').textContent = `${summary.total ?? (summary.files + summary.dirs)} ${(summary.total ?? 0) === 1 ? 'item' : 'items'} · ${fmtSize(summary.size)}${summary.partial ? '+' : ''}`;
        const modified = $$('#detailsInfo .info-row')[3];
        const created = $$('#detailsInfo .info-row')[4];
        if (modified) modified.querySelector('.info-v').textContent = fmtDateFull(summary.mtime);
        if (created) created.querySelector('.info-v').textContent = fmtDateFull(summary.created);
      });
    }
    const media = $('#detailsMedia', el.details);
    if (media) appendMediaRows(media, entry, alive);
  }

  function updateDetails() {
    if (detailsVisible()) renderDetails();
  }

  // ---------------------------------------------------------------- actions

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Link copied to clipboard', 'ok');
    } catch {
      window.prompt('Copy this link', text);
    }
  }

  function shareUrlFor(id) {
    return `${state.publicUrl || location.origin}/s/${id}`;
  }

  function copyLink(entries) {
    const list = entries.length ? entries : selectedEntries();
    if (!list.length) return;
    const urls = list.map((entry) => location.origin + rawUrl(entry.path));
    copyText(urls.join('\n'));
  }

  function download(entry) {
    const a = document.createElement('a');
    a.href = `${rawUrl(entry.path)}?download=1`;
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function downloadEntries(entries) {
    const list = (entries || []).filter(Boolean);
    if (!list.length) return;
    if (list.length === 1 && !list[0].dir) {
      download(list[0]);
      return;
    }
    const params = new URLSearchParams();
    for (const entry of list) params.append('paths', entry.path);
    location.href = `/_api/zip?${params.toString()}`;
  }

  function openEntryMenu(entry, opts = {}) {
    const multi = state.selection.size > 1 && state.selection.has(entry.path);
    if (multi) {
      openSelectionMenu(opts);
      return;
    }
    const items = [];
    items.push({ type: 'item', label: 'Open', icon: I.external, onClick: () => openEntry(entry) });
    items.push({ type: 'item', label: 'Download', icon: I.download, onClick: () => downloadEntries([entry]) });
    if (canEditText(entry)) items.push({ type: 'item', label: 'Edit', icon: I.rename, onClick: () => openEditor(entry) });
    const writes = [];
    if (can('rename')) writes.push({ type: 'item', label: 'Rename', icon: I.rename, onClick: () => openRename(entry) });
    if (can('copy')) writes.push({ type: 'item', label: 'Make a copy', icon: I.copy, onClick: () => makeCopy([entry]) });
    if (can('move')) writes.push({ type: 'item', label: 'Move to…', icon: I.move, onClick: () => openMoveDialog([entry]) });
    if (writes.length) { items.push({ type: 'sep' }); items.push(...writes); }
    const shared = [];
    if (can('share')) shared.push({ type: 'item', label: 'Share', icon: I.share, onClick: () => openShareDialog([entry]) });
    shared.push({ type: 'item', label: 'Copy link', icon: I.link, onClick: () => copyLink([entry]) });
    items.push({ type: 'sep' });
    items.push(...shared);
    items.push({ type: 'sep' });
    items.push({ type: 'item', label: 'Details', icon: I.info, onClick: () => { if (!detailsVisible()) openDetails(); } });
    if (can('delete')) {
      items.push({ type: 'sep' });
      items.push({ type: 'item', label: 'Delete', icon: I.trash, danger: true, onClick: () => openDeleteDialog([entry]) });
    }
    openMenu({ trigger: opts.anchor || null, x: opts.x, y: opts.y, align: 'end', label: `Actions for ${entry.name}`, items });
  }

  function openSelectionMenu(opts = {}) {
    const entries = selectedEntries();
    if (!entries.length) return;
    const one = entries.length === 1;
    const items = [
      { type: 'item', label: 'Download', icon: I.download, onClick: () => downloadEntries(entries) },
      { type: 'item', label: 'Copy links', icon: I.link, onClick: () => copyLink(entries) },
    ];
    if (can('share')) {
      items.push({
        type: 'item',
        label: 'Share',
        icon: I.share,
        disabled: !one,
        onClick: one ? () => openShareDialog(entries) : undefined,
      });
    }
    const writes = [];
    if (one && canEditText(entries[0])) writes.push({ type: 'item', label: 'Edit', icon: I.rename, onClick: () => openEditor(entries[0]) });
    if (can('rename') && one) writes.push({ type: 'item', label: 'Rename', icon: I.rename, onClick: () => openRename(entries[0]) });
    if (can('copy')) writes.push({ type: 'item', label: 'Make a copy', icon: I.copy, onClick: () => makeCopy(entries) });
    if (can('move')) writes.push({ type: 'item', label: 'Move to…', icon: I.move, onClick: () => openMoveDialog(entries) });
    if (writes.length) { items.push({ type: 'sep' }); items.push(...writes); }
    items.push({ type: 'sep' });
    items.push({ type: 'item', label: 'Details', icon: I.info, onClick: () => { if (!detailsVisible()) openDetails(); } });
    if (can('delete')) {
      items.push({ type: 'sep' });
      items.push({ type: 'item', label: 'Delete', icon: I.trash, danger: true, onClick: () => openDeleteDialog(entries) });
    }
    openMenu({ trigger: opts.anchor || null, x: opts.x, y: opts.y, align: 'end', label: `${entries.length} selected`, items });
  }

  async function makeCopy(entries) {
    try {
      const data = await writeAPI('copy', { paths: entries.map((entry) => entry.path) });
      const failed = (data.results || []).filter((item) => !item.ok);
      if (failed.length) toast(`Copied ${data.results.length - failed.length} · ${failed[0].error}`, 'err');
      else toast(`Copied ${entries.length} item${entries.length === 1 ? '' : 's'}`, 'ok');
      await refreshCurrent();
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  // ---------------------------------------------------------------- menus: sort, filters, folder

  function openSortMenu(trigger) {
    const items = [{ type: 'label', label: 'Sort by' }];
    for (const [key, meta] of Object.entries(SORTS)) {
      items.push({
        type: 'item',
        label: meta.label,
        checked: () => state.sort === key,
        onClick: () => {
          state.sort = key;
          store.set('fs.sort', key);
          render();
        },
      });
    }
    items.push({ type: 'sep' });
    items.push({ type: 'label', label: 'Sort direction' });
    SORTS[state.sort].dir.forEach((label, index) => {
      const descending = index === 1;
      items.push({
        type: 'item',
        label,
        checked: () => state.desc === descending,
        onClick: () => {
          state.desc = descending;
          store.set('fs.desc', descending ? '1' : '0');
          render();
        },
      });
    });
    items.push({ type: 'sep' });
    items.push({ type: 'label', label: 'Folders' });
    [['top', 'On top'], ['mixed', 'Mixed with files']].forEach(([value, label]) => {
      items.push({
        type: 'item',
        label,
        checked: () => state.folders === value,
        onClick: () => {
          state.folders = value;
          store.set('fs.folders', value);
          render();
        },
      });
    });
    openMenu({ trigger, align: 'end', label: 'Sort', items });
  }

  function openTypeMenu(trigger) {
    const counts = new Map();
    for (const entry of (state.results ? state.results.entries : state.data?.entries || [])) {
      const group = groupOf(entry);
      counts.set(group, (counts.get(group) || 0) + 1);
    }
    const items = [{ type: 'label', label: 'Filter by type' }];
    for (const [key, label] of KIND_GROUPS) {
      const count = counts.get(key) || 0;
      if (!count && !state.kinds.has(key)) continue;
      items.push({
        type: 'item',
        label,
        hint: String(count),
        checked: () => state.kinds.has(key),
        onClick: () => {
          if (state.kinds.has(key)) state.kinds.delete(key); else state.kinds.add(key);
          render();
          return false;
        },
      });
    }
    items.push({ type: 'sep' });
    items.push({
      type: 'item',
      label: 'Clear type filter',
      icon: I.x,
      disabled: !state.kinds.size,
      onClick: () => { state.kinds.clear(); render(); },
    });
    openMenu({ trigger, align: 'start', label: 'Type filter', items });
  }

  function openModifiedMenu(trigger) {
    const items = [{ type: 'label', label: 'Modified' }];
    for (const [key, label] of MODIFIED) {
      items.push({
        type: 'item',
        label,
        checked: () => state.modified === key,
        onClick: () => { state.modified = key; render(); },
      });
    }
    items.push({ type: 'sep' });
    items.push({
      type: 'item',
      label: 'Any time',
      checked: () => !state.modified,
      onClick: () => { state.modified = ''; render(); },
    });
    openMenu({ trigger, align: 'start', label: 'Modified filter', items });
  }

  function openNewMenu(trigger) {
    const items = [];
    if (can('mkdir')) items.push({ type: 'item', label: 'New folder', icon: I.folderPlus, onClick: () => openNewFolder() });
    if (can('edit')) items.push({ type: 'item', label: 'New text file', icon: I.rename, onClick: () => openNewTextFile() });
    if (can('upload')) {
      if (items.length) items.push({ type: 'sep' });
      items.push({ type: 'item', label: 'File upload', icon: I.upload, onClick: () => el.fileInput.click() });
      items.push({ type: 'item', label: 'Folder upload', icon: I.folderUp, onClick: () => el.folderInput.click() });
    }
    openMenu({ trigger, align: 'start', label: 'New', items });
  }

  function openCrumbMenu(trigger) {
    const folder = folderEntry();
    const items = [];
    if (can('mkdir')) items.push({ type: 'item', label: 'New folder', icon: I.folderPlus, onClick: () => openNewFolder() });
    if (can('edit')) items.push({ type: 'item', label: 'New text file', icon: I.rename, onClick: () => openNewTextFile() });
    if (can('upload')) {
      if (items.length) items.push({ type: 'sep' });
      items.push({ type: 'item', label: 'File upload', icon: I.upload, onClick: () => el.fileInput.click() });
      items.push({ type: 'item', label: 'Folder upload', icon: I.folderUp, onClick: () => el.folderInput.click() });
    }
    items.push({ type: 'sep' });
    items.push({ type: 'item', label: 'Download', icon: I.download, onClick: () => downloadEntries([folder]) });
    if (can('share') && state.path) {
      items.push({ type: 'item', label: 'Share', icon: I.share, onClick: () => openShareDialog([folder]) });
    }
    items.push({ type: 'item', label: 'Details', icon: I.info, onClick: () => { if (!detailsVisible()) openDetails(); } });
    if (!can('mkdir') && !can('upload') && !can('share')) {
      items.unshift({ type: 'label', label: 'This folder' });
    }
    openMenu({ trigger, align: 'end', label: 'Folder actions', items });
  }

  function openAccountMenu() {
    const items = [
      { type: 'profile', title: state.user || 'Signed in', sub: state.proxyAuth ? 'Signed in via proxy' : 'Signed in' },
    ];
    if (state.auth && !state.proxyAuth) {
      items.push({ type: 'sep' });
      items.push({ type: 'item', label: 'Sign out', icon: I.logout, onClick: signOut });
    }
    openMenu({ trigger: el.accountBtn, align: 'end', label: 'Account', items });
  }

  async function signOut() {
    try {
      await apiFetch('/_api/logout', { method: 'POST', headers: { 'X-Fileserve-Token': state.token } });
    } catch { /* the session is gone either way */ }
    location.href = '/_login';
  }

  // ---------------------------------------------------------------- dialogs

  function openDialog(opts) {
    const {
      title, subtitle = '', body = '', content = null, input = null,
      actions = null, confirm = '', cancel = '', danger = false, wide = false,
      icon = '', submitOnEnter = Boolean(input), dismissible = true, onMount = null,
    } = opts;

    const prevFocus = state.menu?.trigger || document.activeElement;
    const overlayId = pushOverlayEntry();
    let closed = false;
    let busy = false;

    el.modal.hidden = false;
    el.modal.innerHTML = '';
    el.modal.setAttribute('aria-label', String(title).replace(/<[^>]*>/g, ''));
    const card = document.createElement('div');
    card.className = `modal-card${wide ? ' wide' : ''}`;
    card.setAttribute('role', 'document');

    const head = document.createElement('div');
    head.className = 'dialog-head';
    if (icon) {
      const ic = document.createElement('span');
      ic.className = `dialog-ic${danger ? ' danger' : ''}`;
      ic.innerHTML = icon;
      head.appendChild(ic);
    }
    const titles = document.createElement('div');
    titles.className = 'dialog-titles';
    titles.innerHTML = `<h2 class="modal-title" id="dialogTitle">${title}</h2>${subtitle ? `<p class="dialog-sub">${subtitle}</p>` : ''}`;
    head.appendChild(titles);
    card.appendChild(head);

    const bodyEl = document.createElement('div');
    bodyEl.className = 'modal-body';
    if (body) bodyEl.innerHTML = body;
    if (content) bodyEl.appendChild(content);
    card.appendChild(bodyEl);

    let inputEl = null;
    if (input) {
      const field = document.createElement('div');
      field.className = 'field';
      field.innerHTML = `<input id="dialogInput" type="text" placeholder="${esc(input.placeholder || '')}" value="${esc(input.value || '')}" autocomplete="off" spellcheck="false" aria-label="${esc(input.label || title)}">`;
      bodyEl.appendChild(field);
      inputEl = field.querySelector('input');
      if (input.select) {
        requestAnimationFrame(() => {
          inputEl.focus();
          inputEl.setSelectionRange(input.select[0], input.select[1]);
        });
      }
    }

    const errorEl = document.createElement('div');
    errorEl.className = 'modal-error';
    errorEl.hidden = true;
    errorEl.setAttribute('role', 'alert');
    card.appendChild(errorEl);

    const actionsEl = document.createElement('div');
    actionsEl.className = 'modal-actions';
    card.appendChild(actionsEl);
    el.modal.appendChild(card);

    const showError = (message) => {
      errorEl.hidden = false;
      errorEl.textContent = message;
    };

    function setBusy(value) {
      busy = value;
      for (const btn of $$('button', actionsEl)) btn.disabled = value;
      card.setAttribute('aria-busy', String(value));
    }

    function setActions(list) {
      actionsEl.innerHTML = '';
      for (const def of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn dialog-btn ${def.tone === 'filled' ? 'primary' : def.tone === 'danger' ? 'danger' : def.tone === 'tonal' ? 'tonal' : 'ghost'}`;
        btn.textContent = def.label;
        btn.disabled = Boolean(def.disabled);
        if (def.title) btn.title = def.title;
        btn.addEventListener('click', async () => {
          if (busy) return;
          if (!def.onClick) { close(); return; }
          errorEl.hidden = true;
          setBusy(true);
          try {
            const result = await def.onClick(api);
            if (result !== false) close();
          } catch (err) {
            showError(err?.message || 'Something went wrong');
          } finally {
            if (!closed) setBusy(false);
          }
        });
        actionsEl.appendChild(btn);
      }
    }

    const api = {
      root: card,
      body: bodyEl,
      input: inputEl,
      setTitle(text) {
        $('.modal-title', card).textContent = text;
      },
      setSubtitle(text) {
        let node = $('.dialog-sub', card);
        if (!node) {
          node = document.createElement('p');
          node.className = 'dialog-sub';
          $('.dialog-titles', card).appendChild(node);
        }
        node.textContent = text;
        node.hidden = !text;
      },
      setActions,
      setBody(node) {
        bodyEl.replaceChildren(node);
        bodyEl.scrollTop = 0;
      },
      setError: showError,
      clearError() { errorEl.hidden = true; },
      close,
      overlayId,
    };

    function close(fromPop = false) {
      if (closed) return;
      closed = true;
      el.modal.hidden = true;
      el.modal.innerHTML = '';
      el.modal.onclick = null;
      el.modal.onkeydown = null;
      state.closeModal = null;
      document.body.style.overflow = state.lb || state.detailsSheet ? 'hidden' : '';
      if (!fromPop) consumeOverlay(overlayId);
      if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
    }

    const defaultActions = actions || [
      cancel ? { label: cancel, tone: 'ghost' } : null,
      confirm ? { label: confirm, tone: danger ? 'danger' : 'filled', onClick: opts.onConfirm } : null,
    ].filter(Boolean);

    setActions(defaultActions);

    el.modal.onclick = (event) => {
      if (event.target === el.modal && dismissible) close();
    };

    el.modal.onkeydown = (event) => {
      if (event.key === 'Tab') {
        const focusables = $$('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])', card)
          .filter((node) => node.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.body.style.overflow = 'hidden';

    if (inputEl && !input?.select) {
      requestAnimationFrame(() => { inputEl.focus(); inputEl.select(); });
    } else if (!inputEl) {
      const target = danger ? $('.ghost', actionsEl) : (actionsEl.lastElementChild || actionsEl.firstElementChild);
      requestAnimationFrame(() => target?.focus({ preventScroll: true }));
    }

    if (inputEl && submitOnEnter) {
      inputEl.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        actionsEl.lastElementChild?.click();
      });
    }

    state.closeModal = (fromPop) => close(fromPop);
    onMount?.(api);
    return api;
  }

  // ---------------------------------------------------------------- dialog: folder & file writes

  function openNewFolder() {
    openDialog({
      title: 'New folder',
      input: { placeholder: 'Folder name', label: 'Folder name' },
      confirm: 'Create',
      cancel: 'Cancel',
      onConfirm: async (dialog) => {
        const name = dialog.input.value.trim();
        if (!name) throw new Error('Type a folder name');
        await writeAPI('mkdir', { dir: state.path, name });
        toast(`Folder “${name}” created`, 'ok');
        await refreshCurrent();
      },
    });
  }

  function openRename(entry) {
    const dot = entry.name.lastIndexOf('.');
    const stem = entry.dir || dot <= 0 ? entry.name : entry.name.slice(0, dot);
    const select = [0, stem.length];
    openDialog({
      title: 'Rename',
      body: `<p class="dialog-path">${esc(entry.name)}</p>`,
      input: { value: entry.name, label: 'New name', select },
      confirm: 'Rename',
      cancel: 'Cancel',
      onConfirm: async (dialog) => {
        const name = dialog.input.value.trim();
        if (!name) throw new Error('Type a name');
        if (name === entry.name) return;
        await writeAPI('rename', { path: entry.path, name });
        const parent = entry.path.includes('/') ? entry.path.split('/').slice(0, -1).join('/') : '';
        state.selection.clear();
        state.selection.add(parent ? `${parent}/${name}` : name);
        toast(`Renamed to “${name}”`, 'ok');
        await refreshCurrent();
      },
    });
  }

  function openDeleteDialog(entries) {
    const list = entries.length ? entries : selectedEntries();
    if (!list.length) return;
    const n = list.length;
    const names = list.slice(0, 8).map((entry) => `<li>${esc(entry.name)}</li>`).join('');
    openDialog({
      icon: I.trash,
      title: n === 1 ? 'Delete permanently?' : `Delete ${n} items permanently?`,
      body: `<p>${n === 1
        ? `“<strong>${esc(list[0].name)}</strong>” will be deleted forever.`
        : `${n} items will be deleted forever.`} This can’t be undone.</p>
        ${n > 1 ? `<ul class="delete-list">${names}${n > 8 ? `<li>+ ${n - 8} more</li>` : ''}</ul>` : ''}`,
      confirm: n === 1 ? 'Delete' : `Delete ${n} items`,
      cancel: 'Cancel',
      danger: true,
      onConfirm: async () => {
        const data = await writeAPI('delete', { paths: list.map((entry) => entry.path) });
        const failed = (data.results || []).filter((item) => !item.ok);
        if (failed.length) toast(`${data.results.length - failed.length} deleted · ${failed[0].error}`, 'err');
        else toast(`Deleted ${n} item${n === 1 ? '' : 's'}`, 'ok');
        for (const entry of list) state.selection.delete(entry.path);
        if (!state.selection.size) state.touchSelect = false;
        await refreshCurrent();
      },
    });
  }

  function openMoveDialog(entries) {
    const paths = entries.map((entry) => entry.path);
    const moving = entries.filter((entry) => entry.dir).map((entry) => entry.path);
    let dest = '';
    let invalid = false;
    const content = document.createElement('div');
    content.className = 'move-dialog';
    content.innerHTML = `<nav class="move-crumbs" id="moveCrumbs" aria-label="Destination"></nav>
      <div class="move-list" id="moveList"><div class="move-loading">Loading…</div></div>
      <p class="move-note" id="moveNote" hidden>You can’t move a folder into itself.</p>`;

    async function doMove() {
      if (invalid) throw new Error('Choose a different folder');
      const data = await writeAPI('move', { paths, dest });
      const failed = (data.results || []).filter((item) => !item.ok);
      if (failed.length) toast(`${data.results.length - failed.length} moved · ${failed[0].error}`, 'err');
      else toast(`Moved ${entries.length} item${entries.length === 1 ? '' : 's'}`, 'ok');
      state.selection.clear();
      state.touchSelect = false;
      await refreshCurrent();
    }

    const dialog = openDialog({
      title: 'Move to…',
      subtitle: `${entries.length} item${entries.length === 1 ? '' : 's'}`,
      content,
      confirm: 'Move here',
      cancel: 'Cancel',
      wide: true,
      onConfirm: doMove,
    });
    browse('');

    async function browse(path) {
      dest = path;
      invalid = moving.some((source) => path === source || path.startsWith(`${source}/`));
      const crumbs = crumbsFor(path);
      if (crumbs[0]) crumbs[0] = { ...crumbs[0], name: state.data?.root?.name || 'files' };
      $('#moveCrumbs', content).innerHTML = crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1;
        const sep = index ? `<span class="crumb-sep">${I.chevron}</span>` : '';
        return `${sep}<button type="button" class="move-crumb${last ? ' current' : ''}" data-dest="${esc(crumb.path)}" ${last ? 'aria-current="page"' : ''}>${esc(crumb.name)}</button>`;
      }).join('');
      const list = $('#moveList', content);
      list.innerHTML = '<div class="move-loading">Loading…</div>';
      $('#moveNote', content).hidden = !invalid;
      dialog.setActions([
        { label: 'Cancel', tone: 'ghost' },
        { label: 'Move here', tone: 'filled', disabled: invalid, onClick: doMove },
      ]);
      try {
        const data = await fetchPage(path, 0, 1000);
        const folders = data.entries.filter((entry) => entry.dir);
        if (!folders.length) {
          list.innerHTML = '<div class="move-empty">No subfolders here. You can move the items into this folder.</div>';
          return;
        }
        list.innerHTML = folders.map((folder) => {
          const blocked = moving.some((source) => folder.path === source || folder.path.startsWith(`${source}/`));
          return `<button type="button" class="move-row" data-dest="${esc(folder.path)}" ${blocked ? 'disabled title="This folder is inside an item being moved"' : ''}>
            <span class="type-ic k-dir">${glyph('dir')}</span>
            <span class="move-name">${esc(folder.name)}</span>
            <span class="move-go">${I.chevronRight}</span>
          </button>`;
        }).join('');
      } catch (err) {
        list.innerHTML = `<div class="move-empty">${esc(err.message)}</div>`;
      }
    }

    content.addEventListener('click', (event) => {
      const crumb = event.target.closest('[data-dest]');
      if (!crumb || crumb.disabled) return;
      browse(crumb.dataset.dest);
    });
  }

  // ---------------------------------------------------------------- share dialogs

  const EXPIRIES = [
    ['1h', '1 hour'], ['24h', '24 hours'], ['72h', '3 days'], ['7d', '7 days'], ['never', 'Never'],
  ];

  function openShareDialog(entries) {
    if (entries.length !== 1) {
      toast('Select one item to share', 'warn');
      return;
    }
    const entry = entries[0];
    let expiry = '72h';
    const content = document.createElement('div');
    content.className = 'share-dialog';
    content.innerHTML = `
      <p class="share-subject"><span class="type-ic k-${entry.dir ? 'dir' : entry.kind}">${glyph(entry.dir ? 'dir' : entry.kind)}</span><span>/${esc(entry.path)}</span></p>
      <div class="field-label" id="expiryLabel">Link expires</div>
      <div class="expiry-seg" role="radiogroup" aria-labelledby="expiryLabel">
        ${EXPIRIES.map(([value, label]) => `<button type="button" class="seg-chip${value === expiry ? ' on' : ''}" role="radio" aria-checked="${value === expiry}" data-expiry="${value}">${label}</button>`).join('')}
      </div>
      <label class="field-label" for="sharePassword">Password (optional)</label>
      <div class="field"><input id="sharePassword" type="password" autocomplete="new-password" placeholder="Leave empty for none"></div>
      <button type="button" class="btn ghost manage-link" data-manage>${I.link}<span>Manage share links</span></button>`;

    const dialog = openDialog({
      icon: I.share,
      title: 'Share',
      content,
      confirm: 'Create link',
      cancel: 'Cancel',
      submitOnEnter: false,
      onConfirm: async () => {
        const password = $('#sharePassword', content).value;
        const payload = { path: entry.path, expiry };
        if (password) payload.password = password;
        const data = await writeAPI('share', payload);
        showShareResult(dialog, entry, data);
        return false;
      },
    });

    content.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-expiry]');
      if (chip) {
        expiry = chip.dataset.expiry;
        for (const button of $$('[data-expiry]', content)) {
          const on = button.dataset.expiry === expiry;
          button.classList.toggle('on', on);
          button.setAttribute('aria-checked', String(on));
        }
        return;
      }
      if (event.target.closest('[data-manage]')) showManageShares(dialog, entry);
    });
  }

  function showShareResult(dialog, entry, data) {
    const url = data.url || shareUrlFor(data.id);
    const content = document.createElement('div');
    content.className = 'share-dialog';
    content.innerHTML = `
      <p class="share-subject"><span class="type-ic k-${entry.dir ? 'dir' : entry.kind}">${glyph(entry.dir ? 'dir' : entry.kind)}</span><span>/${esc(entry.path)}</span></p>
      <div class="link-box">
        <input type="text" readonly value="${esc(url)}" aria-label="Share link">
        <button type="button" class="btn tonal" data-copy-link>${I.copy}<span>Copy</span></button>
      </div>
      <p class="dialog-hint">${entry.dir ? 'Anyone with the link can browse this folder.' : 'Anyone with the link can open this file.'} ${esc(expiryLabel(data.expiresAt))}.</p>
      <button type="button" class="btn ghost manage-link" data-manage>${I.link}<span>Manage share links</span></button>`;
    dialog.setTitle('Link created');
    dialog.setSubtitle('');
    dialog.setBody(content);
    dialog.setActions([{ label: 'Done', tone: 'filled' }]);
    content.addEventListener('click', (event) => {
      if (event.target.closest('[data-copy-link]')) {
        copyText(url);
        return;
      }
      if (event.target.closest('[data-manage]')) showManageShares(dialog, entry);
    });
    setTimeout(() => $('[data-copy-link]', content)?.focus({ preventScroll: true }), 40);
  }

  async function showManageShares(dialog) {
    const content = document.createElement('div');
    content.className = 'share-dialog manage';
    content.innerHTML = '<div class="share-loading">Loading share links…</div>';
    dialog.setTitle('Shared links');
    dialog.setSubtitle('');
    dialog.setBody(content);
    dialog.setActions([{ label: 'Done', tone: 'filled' }]);

    async function render() {
      try {
        const res = await apiFetch('/_api/shares');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load share links');
        const shares = data.shares || [];
        if (!shares.length) {
          content.innerHTML = '<div class="share-empty">No share links yet.</div>';
          return;
        }
        content.innerHTML = shares.map((share) => `
          <div class="share-row">
            <span class="type-ic k-${share.dir ? 'dir' : kindOfName(share.path)}">${glyph(share.dir ? 'dir' : kindOfName(share.path))}</span>
            <span class="share-info">
              <span class="share-path" title="/${esc(share.path)}">/${esc(share.path)}</span>
              <span class="share-meta">${esc(expiryLabel(share.expiresAt))}${share.hasPassword ? ` <span class="lock" title="Password protected">${I.lock}</span>` : ''}</span>
            </span>
            <button type="button" class="btn ghost share-row-btn" data-share-copy="${esc(share.id)}">Copy</button>
            <button type="button" class="btn ghost danger share-row-btn" data-share-revoke="${esc(share.id)}">Revoke</button>
          </div>`).join('');
      } catch (err) {
        content.innerHTML = `<div class="share-empty">${esc(err.message)}</div>`;
      }
    }

    content.addEventListener('click', async (event) => {
      const copy = event.target.closest('[data-share-copy]');
      if (copy) {
        copyText(shareUrlFor(copy.dataset.shareCopy));
        return;
      }
      const revoke = event.target.closest('[data-share-revoke]');
      if (!revoke) return;
      revoke.disabled = true;
      try {
        await writeAPI('share/revoke', { id: revoke.dataset.shareRevoke });
        toast('Share link revoked', 'ok');
        await render();
      } catch (err) {
        toast(err.message, 'err');
        revoke.disabled = false;
      }
    });

    await render();
  }

  // ---------------------------------------------------------------- text editor

  function openNewTextFile() {
    openDialog({
      title: 'New text file',
      input: { placeholder: 'notes.txt', label: 'File name' },
      confirm: 'Create',
      cancel: 'Cancel',
      onConfirm: async (dialog) => {
        let name = dialog.input.value.trim();
        if (!name) throw new Error('Type a file name');
        if (!name.includes('.')) name += '.txt';
        const path = state.path ? `${state.path}/${name}` : name;
        const data = await writeAPI('save', { create: true, path, content: '' });
        toast(`Created “${data.name}”`, 'ok');
        await refreshCurrent({ keepScroll: true, keepSelection: true });
        openEditor({ name: data.name, path: data.path, kind: 'text', ext: 'txt' }, {
          content: '',
          mtime: data.mtime,
        });
      },
    });
  }

  async function openEditor(entry, opts = {}) {
    if (!can('edit') || !entry || entry.dir) return;
    if (state.editor) { toast('Close the open editor first', 'warn'); return; }
    let content = typeof opts.content === 'string' ? opts.content : null;
    let mtime = Number.isFinite(opts.mtime) ? opts.mtime : null;
    if (content === null || mtime === null) {
      try {
        const res = await apiFetch(`/_api/text?path=${encodeURIComponent(entry.path)}&full=1`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          toast(data.error || 'Could not open this file', 'err');
          return;
        }
        if (res.headers.get('X-Truncated') === 'true') {
          toast('This file is too large to edit (5 MB max)', 'err');
          return;
        }
        content = await res.text();
        mtime = Number(res.headers.get('X-Mtime')) || null;
      } catch (err) {
        toast(err.message || 'Could not open this file', 'err');
        return;
      }
    }
    state.editor = {
      entry,
      path: entry.path,
      name: opts.name || entry.name,
      content,
      original: content,
      mtime,
      saving: false,
      id: pushOverlayEntry(),
      returnFocus: document.activeElement,
    };
    el.editor.hidden = false;
    document.body.classList.add('editor-open');
    document.body.style.overflow = 'hidden';
    renderEditor();
    closeMenu();
  }

  function renderEditor() {
    const ed = state.editor;
    if (!ed) return;
    el.editor.innerHTML = `
      <div class="editor-top">
        <button type="button" class="btn icon" data-editor="close" title="Close (Esc)" aria-label="Close editor">${I.chevronLeft}</button>
        <span class="type-ic k-${ed.entry.kind}">${glyph(ed.entry.kind)}</span>
        <span class="editor-name" title="${esc(ed.name)}">${esc(ed.name)}</span>
        <span class="editor-path" title="/${esc(ed.path)}">/${esc(ed.path)}</span>
        <span class="editor-dirty" id="editorDirty" hidden>Unsaved</span>
        <button type="button" class="editor-save" data-editor="save" disabled>Save</button>
      </div>
      <div class="editor-body">
        <pre class="editor-lines" id="editorLines" aria-hidden="true"></pre>
        <textarea class="editor-text" id="editorText" spellcheck="false" wrap="off" aria-label="File content"></textarea>
      </div>
      <div class="editor-foot">
        <span>Tab inserts 2 spaces</span>
        <span>Ctrl/⌘S saves</span>
        <span class="editor-error" id="editorError"></span>
        <span class="editor-pos" id="editorPos">Ln 1, Col 1</span>
      </div>`;
    const text = $('#editorText', el.editor);
    text.value = ed.content;
    updateEditorLines();
    updateEditorChrome();
    updateEditorPos();
    requestAnimationFrame(() => text.focus());

    text.addEventListener('input', () => {
      if (!state.editor) return;
      state.editor.content = text.value;
      updateEditorChrome();
      scheduleEditorLines();
      updateEditorPos();
    });
    text.addEventListener('scroll', () => {
      const lines = $('#editorLines', el.editor);
      if (lines) lines.scrollTop = text.scrollTop;
    });
    text.addEventListener('click', updateEditorPos);
    text.addEventListener('keyup', updateEditorPos);
    text.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = text.selectionStart;
        const end = text.selectionEnd;
        text.setRangeText('  ', start, end, 'end');
        state.editor.content = text.value;
        updateEditorChrome();
        scheduleEditorLines();
        updateEditorPos();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveEditor();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        requestCloseEditor();
      }
    });
    el.editor.addEventListener('click', (event) => {
      if (event.target.closest('[data-editor="close"]')) requestCloseEditor();
      else if (event.target.closest('[data-editor="save"]')) saveEditor();
    });
  }

  let editorLinesRaf = 0;
  function scheduleEditorLines() {
    if (editorLinesRaf) return;
    editorLinesRaf = requestAnimationFrame(() => {
      editorLinesRaf = 0;
      updateEditorLines();
    });
  }

  function updateEditorLines() {
    const ed = state.editor;
    if (!ed) return;
    const lines = $('#editorLines', el.editor);
    if (!lines) return;
    const count = ed.content.split('\n').length;
    if (count > 10000) {
      lines.hidden = true;
      return;
    }
    lines.hidden = false;
    lines.textContent = Array.from({ length: count }, (_, i) => String(i + 1)).join('\n');
    lines.scrollTop = $('#editorText', el.editor)?.scrollTop || 0;
  }

  function updateEditorChrome() {
    const ed = state.editor;
    if (!ed) return;
    const dirty = ed.content !== ed.original;
    const indicator = $('#editorDirty', el.editor);
    if (indicator) indicator.hidden = !dirty;
    const save = $('[data-editor="save"]', el.editor);
    if (save) {
      save.disabled = !dirty || ed.saving;
      save.textContent = ed.saving ? 'Saving…' : 'Save';
    }
  }

  function updateEditorPos() {
    const ed = state.editor;
    const text = $('#editorText', el.editor);
    const pos = $('#editorPos', el.editor);
    if (!ed || !text || !pos) return;
    const before = text.value.slice(0, text.selectionStart);
    const line = before.split('\n').length;
    const col = pos ? (before.length - before.lastIndexOf('\n')) : 1;
    pos.textContent = `Ln ${line}, Col ${col}`;
  }

  function editorDirty() {
    return Boolean(state.editor && state.editor.content !== state.editor.original);
  }

  function requestCloseEditor() {
    const ed = state.editor;
    if (!ed) return;
    if (ed.content === ed.original) {
      closeEditor({ force: true });
      return;
    }
    openDialog({
      icon: I.warning,
      title: 'Discard unsaved changes?',
      body: `<strong>${esc(ed.name)}</strong> has changes that have not been saved.`,
      actions: [
        { label: 'Keep editing', tone: 'ghost' },
        { label: 'Discard', tone: 'danger', onClick: () => { closeEditor({ force: true }); } },
      ],
    });
  }

  function closeEditor({ force = false, fromPop = false } = {}) {
    const ed = state.editor;
    if (!ed) return;
    if (!force && ed.content !== ed.original) {
      requestCloseEditor();
      return;
    }
    const id = ed.id;
    const focus = ed.returnFocus;
    state.editor = null;
    el.editor.hidden = true;
    el.editor.innerHTML = '';
    document.body.classList.remove('editor-open');
    document.body.style.overflow = state.lb || state.detailsSheet || state.closeModal ? 'hidden' : '';
    if (!fromPop) consumeOverlay(id);
    if (focus?.isConnected) focus.focus({ preventScroll: true });
  }

  async function reloadEditor(newMtime) {
    const ed = state.editor;
    if (!ed) return;
    const res = await apiFetch(`/_api/text?path=${encodeURIComponent(ed.path)}&full=1`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Could not reload this file');
    }
    if (res.headers.get('X-Truncated') === 'true') throw new Error('The file is now too large to edit');
    ed.content = await res.text();
    ed.original = ed.content;
    ed.mtime = newMtime ?? (Number(res.headers.get('X-Mtime')) || ed.mtime);
    ed.saving = false;
    const text = $('#editorText', el.editor);
    if (text) text.value = ed.content;
    updateEditorLines();
    updateEditorChrome();
    updateEditorPos();
    toast('Reloaded from disk', 'ok');
  }

  function openSaveConflict(newMtime) {
    const ed = state.editor;
    if (!ed) return;
    openDialog({
      icon: I.warning,
      title: 'Changed on disk',
      body: 'This file changed since you opened it. Reload the version on disk, or overwrite it with your changes.',
      actions: [
        { label: 'Cancel', tone: 'ghost' },
        {
          label: 'Reload',
          tone: 'tonal',
          onClick: async (dialog) => {
            dialog.close();
            try { await reloadEditor(newMtime); } catch (err) { editorError(err.message); }
            return false;
          },
        },
        {
          label: 'Overwrite',
          tone: 'danger',
          onClick: async (dialog) => {
            dialog.close();
            if (state.editor) {
              state.editor.mtime = newMtime;
              await saveEditor();
            }
            return false;
          },
        },
      ],
    });
  }

  function editorError(message) {
    const node = $('#editorError', el.editor);
    if (node) node.textContent = message || '';
    if (message) toast(message, 'err');
  }

  async function saveEditor() {
    const ed = state.editor;
    if (!ed || ed.saving) return;
    ed.saving = true;
    editorError('');
    updateEditorChrome();
    try {
      const res = await apiFetch('/_api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Fileserve-Token': state.token },
        body: JSON.stringify({ path: ed.path, content: ed.content, mtime: ed.mtime }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        ed.mtime = data.mtime;
        ed.size = data.size;
        ed.original = ed.content;
        ed.saving = false;
        updateEditorChrome();
        toast('Saved', 'ok');
        refreshCurrent({ keepScroll: true, keepSelection: true });
        return;
      }
      ed.saving = false;
      updateEditorChrome();
      if (res.status === 409) {
        openSaveConflict(data.mtime);
        return;
      }
      if (res.status === 413) {
        editorError('This file is larger than the 5 MB editing limit');
        return;
      }
      if (res.status === 415) {
        editorError('This is not a text file');
        return;
      }
      editorError(data.error || `Could not save (${res.status})`);
    } catch (err) {
      ed.saving = false;
      updateEditorChrome();
      editorError(err.message || 'Could not save');
    }
  }

  // ---------------------------------------------------------------- uploads

  const MAX_UPLOADS = 3;
  const EXT_KINDS = {
    image: 'jpg jpeg png gif webp avif bmp tif tiff heic svg ico',
    video: 'mp4 webm mov m4v mkv avi ogv',
    audio: 'mp3 wav ogg oga flac m4a aac opus',
    pdf: 'pdf',
    doc: 'doc docx odt rtf',
    sheet: 'xls xlsx ods csv',
    slides: 'ppt pptx odp',
    archive: 'zip gz tgz tar bz2 7z rar',
    text: 'txt md markdown log',
    code: 'js mjs cjs ts jsx tsx json html htm css scss less py rb go rs c h java sh bash yml yaml toml xml',
    font: 'ttf otf woff woff2',
  };
  const EXT_LOOKUP = new Map();
  for (const [kind, exts] of Object.entries(EXT_KINDS)) {
    for (const ext of exts.split(' ')) EXT_LOOKUP.set(ext, kind);
  }

  function kindOfName(name) {
    const ext = String(name).toLowerCase().split('.').pop();
    return EXT_LOOKUP.get(ext) || 'other';
  }

  function enqueueFiles(items, dir) {
    if (!can('upload') || !items.length) return;
    for (const item of items) {
      const file = item.file || item;
      const rawRel = item.rel || file.webkitRelativePath || file.name || 'upload';
      const rel = String(rawRel).replace(/\\/g, '/').replace(/^\/+/, '');
      state.uploads.push({
        id: ++state.uploadSeq,
        file,
        dir,
        rel,
        displayName: rel.split('/').pop(),
        kind: kindOfName(rel),
        status: 'queued',
        loaded: 0,
        total: file.size || 0,
        error: '',
        xhr: null,
      });
    }
    state.uploadsOpen = true;
    state.uploadsCollapsed = false;
    renderUploads();
    pumpUploads();
  }

  function pumpUploads() {
    const active = state.uploads.filter((item) => item.status === 'uploading').length;
    let slots = MAX_UPLOADS - active;
    for (const item of state.uploads) {
      if (slots <= 0) break;
      if (item.status !== 'queued') continue;
      startUpload(item);
      slots -= 1;
    }
    renderUploads();
  }

  const RESUMABLE_OVER = 50 * 1024 * 1024;
  const UPLOAD_CHUNK = 50 * 1024 * 1024;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function uploadRequest(item, method, url, body = null, base = 0) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      item.xhr = xhr;
      xhr.open(method, url);
      xhr.setRequestHeader('X-Fileserve-Token', state.token);
      if (method === 'PUT') xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = (event) => {
        if (method !== 'PUT' || !event.lengthComputable) return;
        item.loaded = base + event.loaded;
        scheduleUploadRender();
      };
      xhr.onload = () => {
        item.xhr = null;
        let payload = {};
        try { payload = JSON.parse(xhr.responseText || '{}'); } catch { payload = {}; }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ xhr, payload });
          return;
        }
        if (xhr.status === 401) loginRedirect();
        const err = new Error(payload.error || `Upload failed (${xhr.status})`);
        err.status = xhr.status;
        err.payload = payload;
        err.xhr = xhr;
        reject(err);
      };
      xhr.onerror = () => {
        item.xhr = null;
        const err = new Error('Network error');
        err.xhr = xhr;
        reject(err);
      };
      xhr.onabort = () => {
        item.xhr = null;
        const err = new Error('Upload canceled');
        err.name = 'AbortError';
        reject(err);
      };
      xhr.send(body);
    });
  }

  function completeUpload(item, payload, full) {
    item.status = 'done';
    item.loaded = item.total;
    item.note = '';
    item.displayName = payload.name || item.displayName;
    item.path = payload.path || full;
    scheduleRefreshAfterUpload(item.dir);
    refreshDisk();
    pumpUploads();
  }

  function failUpload(item, err) {
    if (item.status === 'canceled' || err?.name === 'AbortError') return;
    item.status = 'error';
    item.note = '';
    item.error = err?.message || 'Upload failed';
    pumpUploads();
  }

  async function uploadResumable(item, full) {
    const size = item.file.size;
    const url = `/_api/upload?path=${encodeURIComponent(full)}&total=${size}`;
    let offset = 0;
    try {
      const head = await uploadRequest(item, 'HEAD', url);
      const reported = Number(head.xhr.getResponseHeader('Upload-Offset'));
      if (Number.isFinite(reported) && reported >= 0 && reported <= size) offset = reported;
    } catch (err) {
      if (item.status === 'canceled' || err.name === 'AbortError' || err.status === 401) return;
      throw err;
    }
    item.loaded = offset;
    item.note = offset > 0 ? `resuming at ${fmtSize(offset)}` : '';
    scheduleUploadRender();

    while (offset < size) {
      if (item.status === 'canceled') return;
      const end = Math.min(offset + UPLOAD_CHUNK, size);
      const chunk = item.file.slice(offset, end);
      const base = offset;
      let attempt = 0;
      let advanced = false;
      while (!advanced) {
        if (item.status === 'canceled') return;
        try {
          const { xhr, payload } = await uploadRequest(item, 'PUT', `${url}&offset=${offset}`, chunk, base);
          if (xhr.status === 201 || payload.partial !== true) {
            completeUpload(item, payload, full);
            return;
          }
          const received = Number(payload.received ?? payload.offset);
          offset = Number.isFinite(received) ? received : end;
          item.note = '';
          item.loaded = offset;
          scheduleUploadRender();
          advanced = true;
        } catch (err) {
          if (item.status === 'canceled' || err.name === 'AbortError' || err.status === 401) return;
          if (err.status === 409) {
            const header = Number(err.xhr?.getResponseHeader('Upload-Offset'));
            const next = Number.isFinite(header) ? header : Number(err.payload?.offset);
            if (Number.isFinite(next) && next >= 0 && next <= size) {
              offset = next;
              item.loaded = next;
              scheduleUploadRender();
              advanced = true;
              continue;
            }
          }
          attempt += 1;
          if (attempt > 3) throw err;
          item.note = `retrying ${attempt}/3`;
          scheduleUploadRender();
          await sleep(400 * attempt);
        }
      }
    }

    if (item.status === 'canceled') return;
    // Part file is already complete (resumed at 100%): an empty final chunk finalizes it.
    try {
      const fin = await uploadRequest(item, 'PUT', `${url}&offset=${size}`, new Blob([]), size);
      completeUpload(item, fin.payload, full);
    } catch (err) {
      failUpload(item, err);
    }
  }

  function startUpload(item) {
    item.status = 'uploading';
    item.error = '';
    item.note = '';
    item.loaded = 0;
    const full = item.dir ? `${item.dir}/${item.rel}` : item.rel;
    if (item.file.size > RESUMABLE_OVER) {
      uploadResumable(item, full).catch((err) => failUpload(item, err));
      return;
    }
    uploadRequest(item, 'PUT', `/_api/upload?path=${encodeURIComponent(full)}`, item.file)
      .then(({ payload }) => completeUpload(item, payload, full))
      .catch((err) => failUpload(item, err));
  }

  function cancelUpload(id) {
    const item = state.uploads.find((entry) => entry.id === id);
    if (!item) return;
    if (item.status === 'queued' || item.status === 'uploading') {
      item.status = 'canceled';
      item.note = '';
      if (item.xhr) item.xhr.abort();
      scheduleUploadRender();
      pumpUploads();
    }
  }

  function scheduleUploadRender() {
    if (state.uploadRaf) return;
    state.uploadRaf = requestAnimationFrame(() => {
      state.uploadRaf = 0;
      renderUploads();
    });
  }

  function scheduleRefreshAfterUpload(dir) {
    if (dir !== state.path) return;
    state.folderStats.clear();
    metaCache.clear();
    clearTimeout(state.refreshTimer);
    state.refreshTimer = setTimeout(() => {
      refreshCurrent({ keepScroll: true, keepSelection: true });
    }, 600);
  }

  function uploadSummary() {
    const active = state.uploads.filter((item) => item.status === 'uploading' || item.status === 'queued').length;
    const done = state.uploads.filter((item) => item.status === 'done').length;
    const failed = state.uploads.filter((item) => item.status === 'error').length;
    if (active) return `Uploading ${active} item${active === 1 ? '' : 's'}`;
    if (failed && done) return `${done} uploads complete · ${failed} failed`;
    if (failed) return `${failed} upload${failed === 1 ? '' : 's'} failed`;
    return `${done} upload${done === 1 ? '' : 's'} complete`;
  }

  function renderUploads() {
    const active = state.uploads.some((item) => item.status === 'uploading' || item.status === 'queued');
    if (!state.uploadsOpen || !state.uploads.length) {
      el.uploads.hidden = true;
      document.body.classList.remove('uploads-open');
      return;
    }
    el.uploads.hidden = false;
    document.body.classList.add('uploads-open');
    el.uploads.classList.toggle('collapsed', state.uploadsCollapsed);
    const rows = state.uploads.map((item) => {
      const pct = item.total ? Math.min(100, Math.round((item.loaded / item.total) * 100)) : (item.status === 'done' ? 100 : 0);
      const status = item.status === 'error'
        ? `<span class="up-error">${esc(item.error)}</span>`
        : item.status === 'canceled'
          ? '<span class="up-muted">Canceled</span>'
          : item.status === 'done'
            ? `<span class="up-done">${I.check} Complete</span>`
            : item.status === 'queued'
              ? '<span class="up-muted">Waiting…</span>'
              : `<span>${pct}% · ${fmtSize(item.loaded)} of ${fmtSize(item.total)}${item.note ? ` · ${esc(item.note)}` : ''}</span>`;
      const cancellable = item.status === 'queued' || item.status === 'uploading';
      const action = cancellable
        ? `<button type="button" class="icon-btn sm" data-up-cancel="${item.id}" aria-label="Cancel upload of ${esc(item.displayName)}">${I.x}</button>`
        : '';
      return `<div class="up-row ${item.status}" data-up-id="${item.id}">
        <span class="type-ic k-${item.kind}">${glyph(item.kind)}</span>
        <span class="up-info">
          <span class="up-name" title="${esc(item.displayName)}">${esc(item.displayName)}</span>
          <span class="up-bar"><span style="width:${item.status === 'done' ? 100 : pct}%"></span></span>
          <span class="up-status">${status}</span>
        </span>
        ${action}
      </div>`;
    }).join('');
    el.uploads.innerHTML = `
      <div class="up-head">
        <span class="up-title">${esc(uploadSummary())}</span>
        <button type="button" class="icon-btn sm up-collapse" data-up-collapse aria-label="${state.uploadsCollapsed ? 'Expand uploads' : 'Collapse uploads'}" aria-expanded="${!state.uploadsCollapsed}">${I.chevronDown}</button>
        ${active ? '' : `<button type="button" class="icon-btn sm" data-up-close aria-label="Close upload panel">${I.x}</button>`}
      </div>
      <div class="up-list">${rows}</div>`;
  }

  // ---------------------------------------------------------------- drag & drop folders

  let dragDepth = 0;

  function hasFileDrag(event) {
    const types = event.dataTransfer?.types;
    return Boolean(types && Array.from(types).includes('Files'));
  }

  function showDrop() {
    if (!can('upload')) return;
    const name = state.path ? state.path.split('/').pop() : (state.data?.root?.name || 'this folder');
    el.dropDest.textContent = `to “${name}”`;
    el.dropzone.hidden = false;
  }

  function hideDrop() {
    el.dropzone.hidden = true;
  }

  function readEntries(reader) {
    return new Promise((resolve) => {
      reader.readEntries((entries) => resolve(entries), () => resolve([]));
    });
  }

  async function walkEntry(entry, base, out) {
    if (!entry) return;
    if (entry.isFile) {
      const file = await new Promise((resolve) => entry.file(resolve, () => resolve(null)));
      if (file) out.push({ file, rel: base ? `${base}/${file.name}` : file.name });
      return;
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const children = [];
      // readEntries returns batches; call until it answers with an empty list
      for (;;) {
        const batch = await readEntries(reader);
        if (!batch.length) break;
        children.push(...batch);
      }
      const dir = base ? `${base}/${entry.name}` : entry.name;
      for (const child of children) await walkEntry(child, dir, out);
    }
  }

  async function filesFromDrop(dataTransfer) {
    const items = Array.from(dataTransfer.items || []);
    const roots = items
      .filter((item) => item.kind === 'file' && typeof item.webkitGetAsEntry === 'function')
      .map((item) => item.webkitGetAsEntry())
      .filter(Boolean);
    if (!roots.length) return Array.from(dataTransfer.files || []).map((file) => ({ file, rel: file.name }));
    const out = [];
    for (const entry of roots) await walkEntry(entry, '', out);
    return out;
  }

  async function handleDrop(event) {
    event.preventDefault();
    dragDepth = 0;
    hideDrop();
    if (!can('upload')) return;
    if (!event.dataTransfer) return;
    const files = await filesFromDrop(event.dataTransfer);
    if (!files.length) return;
    enqueueFiles(files, state.path);
  }

  // ---------------------------------------------------------------- player
  // Our own video/audio controls in the style of Google Drive's player: a slim
  // progress bar with a vertical handle and controls grouped in translucent pills.

  const P = {
    play: filled('<path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.2-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z"/>'),
    pause: filled('<rect x="6" y="5" width="4" height="14" rx="1.3"/><rect x="14" y="5" width="4" height="14" rx="1.3"/>'),
    replay: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v3.7h3.7"/><path d="m10.5 9.2 4 2.8-4 2.8z" fill="currentColor"/>', 'stroke-width="1.9"'),
    back10: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v3.7h3.7"/><text x="12.3" y="15.1" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor" stroke="none" font-family="Roboto,Arial,sans-serif">10</text>', 'stroke-width="1.9"'),
    fwd10: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 3.5v3.7h-3.7"/><text x="11.7" y="15.1" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor" stroke="none" font-family="Roboto,Arial,sans-serif">10</text>', 'stroke-width="1.9"'),
    volume: svg('<path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z" fill="currentColor"/><path d="M15 9a4 4 0 0 1 0 6"/><path d="M17.6 6.4a7.6 7.6 0 0 1 0 11.2"/>', 'stroke-width="1.9"'),
    muted: svg('<path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z" fill="currentColor"/><path d="m15.5 9.5 5 5M20.5 9.5l-5 5"/>', 'stroke-width="1.9"'),
    fullscreen: svg('<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>', 'stroke-width="2"'),
    exitFullscreen: svg('<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20"/>', 'stroke-width="2"'),
    pip: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" fill="currentColor" stroke="none"/>'),
    next: filled('<path d="M6 6.4v11.2a.9.9 0 0 0 1.4.75l8-5.6a.9.9 0 0 0 0-1.5l-8-5.6A.9.9 0 0 0 6 6.4Z"/><rect x="16.5" y="6" width="2.3" height="12" rx="1.1"/>'),
    prev: filled('<path d="M18 6.4v11.2a.9.9 0 0 1-1.4.75l-8-5.6a.9.9 0 0 1 0-1.5l8-5.6a.9.9 0 0 1 1.4.75Z"/><rect x="5.2" y="6" width="2.3" height="12" rx="1.1"/>'),
  };
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const clock = (seconds) => {
    const total = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  };
  const speedLabel = (rate) => `${rate}x`;

  function applySubtitleChoice(media, lang) {
    let showing = false;
    for (const track of Array.from(media.textTracks || [])) {
      if (track.kind !== 'subtitles') continue;
      const on = !showing && lang !== 'off' && (track.language || 'und') === lang;
      track.mode = on ? 'showing' : 'disabled';
      if (on) showing = true;
    }
    if (showing) store.set('fs.subs', lang);
    else if (lang === 'off') store.set('fs.subs', 'off');
    for (const button of $$('[data-vp="cc"]', el.lb)) {
      button.classList.toggle('on', showing);
      button.setAttribute('aria-pressed', String(showing));
    }
  }

  async function loadSubtitles(media, entry, base = '') {
    if (!media || media._fsSubsPath === entry.path) return;
    media._fsSubsPath = entry.path;
    try {
      const res = await apiFetch(`${base}/_api/subs?path=${encodeURIComponent(entry.path)}`);
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const subtitles = Array.isArray(data.subtitles) ? data.subtitles : [];
      for (const sub of subtitles) {
        if (!sub || !sub.path) continue;
        const track = document.createElement('track');
        track.kind = 'subtitles';
        track.label = sub.label || sub.lang || 'Subtitles';
        track.srclang = sub.lang || 'und';
        track.dataset.lang = sub.lang || 'und';
        track.src = `${base}/_api/vtt?path=${encodeURIComponent(sub.path)}`;
        media.appendChild(track);
      }
      media._fsSubtitles = subtitles;
      if (subtitles.length) applySubtitleChoice(media, store.get('fs.subs', 'off'));
    } catch { /* subtitles are optional */ }
  }

  function playerHtml(entry, { hasPrev, hasNext, media = null }) {
    if (entry.kind === 'audio') return audioPlayerHtml(entry, { hasPrev, hasNext, media });
    const poster = entry.thumb ? `poster="${thumbUrl(entry)}"` : '';
    const pip = document.pictureInPictureEnabled
      ? `<button class="vp-btn vp-pip" data-vp="pip" title="Picture in picture" aria-label="Picture in picture">${P.pip}</button>` : '';
    const fs = `<button class="vp-btn" data-vp="fs" title="Full screen (f)" aria-label="Full screen">${isFullscreen() ? P.exitFullscreen : P.fullscreen}</button>`;
    const mediaTag = media ? '' : `<video class="vp-media" src="${rawUrl(entry.path)}" ${poster} preload="metadata" autoplay playsinline></video>`;
    return `<div class="vp video paused">
      ${mediaTag}
      <div class="vp-spinner"></div>
      <div class="media-error" hidden>
        <strong>Can't play this file</strong>
        <a class="btn tonal" href="${rawUrl(entry.path)}?download=1" download>Download</a>
      </div>
      <button class="vp-big" data-vp="toggle" aria-label="Play">${P.play}</button>
      <div class="vp-seek left"><span>${P.back10}10 seconds</span></div>
      <div class="vp-seek right"><span>${P.fwd10}10 seconds</span></div>
      <div class="vp-controls">
        <div class="vp-progress" aria-label="Seek" role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="vp-track"></div><div class="vp-buffer"></div><div class="vp-played"></div>
          <div class="vp-handle"></div><div class="vp-hover">0:00</div>
        </div>
        <div class="vp-row">
          <div class="vp-group"><button class="vp-btn vp-play" data-vp="toggle" title="Play (k)" aria-label="Play">${P.play}</button></div>
          <div class="vp-group">
            <button class="vp-btn" data-vp="back" title="Back 10 seconds (← or J)" aria-label="Back 10 seconds">${P.back10}</button>
            <button class="vp-btn" data-vp="fwd" title="Forward 10 seconds (→ or L)" aria-label="Forward 10 seconds">${P.fwd10}</button>
            <span class="vp-time">0:00 / 0:00</span>
          </div>
          <div class="vp-group vp-media-nav">
            <button class="vp-btn" data-vp="prev" title="Previous file" aria-label="Previous file" ${hasPrev ? '' : 'disabled'}>${P.prev}</button>
            <button class="vp-btn" data-vp="next" title="Next file" aria-label="Next file" ${hasNext ? '' : 'disabled'}>${P.next}</button>
          </div>
          <div class="vp-spacer"></div>
          <div class="vp-group">
            <span class="vp-cc-wrap"><button class="vp-btn" data-vp="cc" title="Subtitles (c)" aria-label="Subtitles">CC</button></span>
            <span class="vp-vol">
              <button class="vp-btn" data-vp="mute" title="Mute (m)" aria-label="Mute">${P.volume}</button>
              <input type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
            </span>
            <span class="vp-speed-wrap"><button class="vp-btn" data-vp="speed" title="Playback speed" aria-label="Playback speed">1x</button></span>
            ${pip}${fs}
          </div>
        </div>
      </div>
    </div>`;
  }

  function audioPlayerHtml(entry, { hasPrev, hasNext, media = null }) {
    const parent = entry.path.includes('/') ? entry.path.split('/').slice(0, -1).join('/') : '';
    const folder = parent ? `/${parent}` : (state.data?.root?.name || 'fileserve');
    const mediaTag = media ? '' : `<audio class="vp-media" src="${rawUrl(entry.path)}" preload="metadata" autoplay playsinline></audio>`;
    return `<div class="vp audio paused">
      <div class="audio-card">
        <div class="seek-pulse" aria-hidden="true"><span></span></div>
        <div class="audio-head">
          <span class="audio-art" aria-hidden="true">${glyph('audio')}</span>
          <span class="audio-titles">
            <h2 title="${esc(entry.name)}">${esc(entry.name)}</h2>
            <p>${esc(folder)}</p>
          </span>
        </div>
        ${entry.thumb ? `<div class="audio-wave-wrap"><img class="wave audio-wave" src="${thumbUrl(entry)}" alt=""></div>` : ''}
        <div class="audio-progress">
          <div class="vp-progress" aria-label="Seek" role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="vp-track"></div><div class="vp-buffer"></div><div class="vp-played"></div>
            <div class="vp-handle"></div><div class="vp-hover">0:00</div>
          </div>
          <span class="vp-time">0:00 / 0:00</span>
        </div>
        <div class="audio-controls">
          <button class="vp-btn" data-vp="prev" title="Previous track" aria-label="Previous track" ${hasPrev ? '' : 'disabled'}>${P.prev}</button>
          <button class="vp-btn" data-vp="back" title="Back 10 seconds (← or J)" aria-label="Back 10 seconds">${P.back10}</button>
          <button class="vp-btn vp-play audio-play" data-vp="toggle" title="Play (k)" aria-label="Play">${P.play}</button>
          <button class="vp-btn" data-vp="fwd" title="Forward 10 seconds (→ or L)" aria-label="Forward 10 seconds">${P.fwd10}</button>
          <button class="vp-btn" data-vp="next" title="Next track" aria-label="Next track" ${hasNext ? '' : 'disabled'}>${P.next}</button>
          <span class="vp-spacer"></span>
          <span class="vp-speed-wrap"><button class="vp-btn" data-vp="speed" title="Playback speed" aria-label="Playback speed">1x</button></span>
          <span class="vp-vol">
            <button class="vp-btn" data-vp="mute" title="Mute (m)" aria-label="Mute">${P.volume}</button>
            <input type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
          </span>
        </div>
      </div>
      ${mediaTag}
      <div class="audio-error" hidden>
        <strong>Can't play this file</strong>
        <span>${esc(entry.name)}</span>
        <a class="btn tonal" href="${rawUrl(entry.path)}?download=1" download>Download</a>
      </div>
    </div>`;
  }

  function watchMediaFailure(media, root) {
    const fail = () => {
      root.classList.add('media-failed');
      const overlay = $('.media-error', root);
      if (overlay) overlay.hidden = false;
      const error = $('.audio-error', root);
      if (error) error.hidden = false;
      const card = $('.audio-card', root);
      if (card) card.hidden = true;
    };
    media.addEventListener('error', fail);
    if (media.error) fail();
    const timer = setTimeout(() => {
      if (!Number.isFinite(media.duration) || media.duration === 0) fail();
    }, 8000);
    const clear = () => clearTimeout(timer);
    media.addEventListener('loadedmetadata', clear);
    media.addEventListener('canplay', clear);
    media.addEventListener('error', clear);
  }

  function mountPlayer(root) {
    const media = $('.vp-media', root);
    const progress = $('.vp-progress', root);
    const played = $('.vp-played', root);
    const buffer = $('.vp-buffer', root);
    const handle = $('.vp-handle', root);
    const hover = $('.vp-hover', root);
    const time = $('.vp-time', root);
    const playBtn = $('.vp-play', root);
    const big = $('.vp-big', root);
    const muteBtn = $('[data-vp="mute"]', root);
    const volume = $('.vp-vol input', root);
    const speedBtn = $('[data-vp="speed"]', root);
    const ccBtn = $('[data-vp="cc"]', root);
    let dragging = false;

    const savedVolume = Number(store.get('fs.volume'));
    if (store.get('fs.volume') !== null && Number.isFinite(savedVolume)) media.volume = savedVolume;
    media.muted = store.get('fs.muted') === '1';
    media.playbackRate = state.rate || 1;
    media.defaultPlaybackRate = state.rate || 1;

    const duration = () => (Number.isFinite(media.duration) ? media.duration : 0);
    const paint = () => {
      const d = duration();
      const pct = d ? (media.currentTime / d) * 100 : 0;
      played.style.width = `${pct}%`;
      handle.style.left = `${pct}%`;
      progress.setAttribute('aria-valuenow', String(Math.round(pct)));
      time.textContent = `${clock(media.currentTime)} / ${clock(d)}`;
      let end = 0;
      for (let i = 0; i < media.buffered.length; i++) {
        if (media.buffered.start(i) <= media.currentTime + 0.5) end = Math.max(end, media.buffered.end(i));
      }
      buffer.style.width = d ? `${Math.min(100, (end / d) * 100)}%` : '0';
    };
    const syncPlay = () => {
      const paused = media.paused;
      root.classList.toggle('paused', paused);
      root.classList.toggle('ended', media.ended);
      playBtn.innerHTML = paused ? P.play : P.pause;
      playBtn.title = paused ? 'Play (k)' : 'Pause (k)';
      playBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
      if (big) {
        big.innerHTML = media.ended ? P.replay : P.play;
        big.classList.toggle('replay', media.ended);
      }
      pokeChrome();
    };
    const syncVolume = () => {
      const silent = media.muted || media.volume === 0;
      muteBtn.innerHTML = silent ? P.muted : P.volume;
      volume.value = String(media.muted ? 0 : media.volume);
      store.set('fs.volume', media.volume);
      store.set('fs.muted', media.muted ? '1' : '0');
    };

    media.addEventListener('timeupdate', () => { if (!dragging) paint(); });
    ['loadedmetadata', 'durationchange', 'progress', 'seeked'].forEach((type) => media.addEventListener(type, paint));
    ['play', 'pause', 'ended'].forEach((type) => media.addEventListener(type, syncPlay));
    media.addEventListener('waiting', () => root.classList.add('waiting'));
    ['playing', 'canplay', 'pause'].forEach((type) => media.addEventListener(type, () => root.classList.remove('waiting')));
    media.addEventListener('volumechange', syncVolume);
    media.addEventListener('ratechange', () => { speedBtn.textContent = speedLabel(media.playbackRate); });
    speedBtn.textContent = speedLabel(media.playbackRate);
    syncVolume();

    const api = {
      media,
      toggle() {
        if (media.paused || media.ended) media.play().catch(() => {});
        else media.pause();
      },
      seekBy(delta) {
        const d = duration();
        media.currentTime = Math.max(0, Math.min(d || Infinity, media.currentTime + delta));
        flashSeek(delta);
        paint();
      },
      seekTo(fraction) {
        const d = duration();
        if (d) media.currentTime = Math.max(0, Math.min(1, fraction)) * d;
        paint();
      },
      toggleMute() {
        if (media.muted || media.volume === 0) {
          media.muted = false;
          if (media.volume === 0) media.volume = 0.6;
        } else {
          media.muted = true;
        }
      },
      volumeBy(delta) {
        media.muted = false;
        media.volume = Math.max(0, Math.min(1, Math.round((media.volume + delta) * 100) / 100));
      },
    };

    function flashSeek(delta) {
      const side = $(`.vp-seek.${delta < 0 ? 'left' : 'right'}`, root);
      if (side) {
        side.classList.add('show');
        clearTimeout(side.timer);
        side.timer = setTimeout(() => side.classList.remove('show'), 450);
        return;
      }
      const pulse = $('.seek-pulse', root);
      if (!pulse) return;
      const label = $('span', pulse);
      if (label) label.textContent = delta < 0 ? '−10 s' : '+10 s';
      pulse.classList.add('show');
      clearTimeout(pulse.timer);
      pulse.timer = setTimeout(() => pulse.classList.remove('show'), 550);
    }

    const fractionAt = (event) => {
      const rect = progress.getBoundingClientRect();
      return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    };
    const showHover = (fraction) => {
      hover.style.left = `${fraction * 100}%`;
      hover.textContent = clock(fraction * duration());
    };
    progress.addEventListener('pointerdown', (event) => {
      dragging = true;
      progress.classList.add('dragging');
      progress.setPointerCapture(event.pointerId);
      const f = fractionAt(event);
      showHover(f);
      api.seekTo(f);
      event.preventDefault();
    });
    progress.addEventListener('pointermove', (event) => {
      const f = fractionAt(event);
      showHover(f);
      if (dragging) {
        played.style.width = `${f * 100}%`;
        handle.style.left = `${f * 100}%`;
        api.seekTo(f);
      }
    });
    const endDrag = () => {
      dragging = false;
      progress.classList.remove('dragging');
      paint();
    };
    progress.addEventListener('pointerup', endDrag);
    progress.addEventListener('pointercancel', endDrag);

    // click/drag the waveform itself to seek (audio player)
    const wave = $('.audio-wave', root);
    if (wave) {
      let waveDrag = false;
      const scrape = (event) => {
        const rect = wave.getBoundingClientRect();
        api.seekTo(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)));
      };
      wave.addEventListener('pointerdown', (event) => {
        waveDrag = true;
        try { wave.setPointerCapture(event.pointerId); } catch { /* synthetic pointer */ }
        scrape(event);
        event.preventDefault();
      });
      wave.addEventListener('pointermove', (event) => { if (waveDrag) scrape(event); });
      const endWave = () => { waveDrag = false; };
      wave.addEventListener('pointerup', endWave);
      wave.addEventListener('pointercancel', endWave);
    }

    volume.addEventListener('input', () => {
      media.volume = Number(volume.value);
      media.muted = media.volume === 0;
    });

    function closeMenu() {
      $('.vp-menu', root)?.remove();
    }
    function openSpeedMenu() {
      if ($('.vp-menu', root)) return closeMenu();
      const menu = document.createElement('div');
      menu.className = 'vp-menu';
      menu.innerHTML = SPEEDS.map((rate) => `<button data-rate="${rate}" class="${rate === media.playbackRate ? 'on' : ''}">${rate === 1 ? 'Normal' : speedLabel(rate)}</button>`).join('');
      speedBtn.parentElement.appendChild(menu);
    }

    function openSubMenu() {
      if (!ccBtn) return;
      if ($('.vp-menu', root)) return closeMenu();
      const tracks = Array.from(media.textTracks || []).filter((track) => track.kind === 'subtitles');
      const current = store.get('fs.subs', 'off');
      const menu = document.createElement('div');
      menu.className = 'vp-menu';
      menu.innerHTML = [
        `<button data-sub="off" class="${current === 'off' || !tracks.length ? 'on' : ''}">Off</button>`,
        ...tracks.map((track) => {
          const lang = track.language || 'und';
          return `<button data-sub="${esc(lang)}" class="${current === lang ? 'on' : ''}">${esc(track.label || lang)}</button>`;
        }),
        tracks.length ? '' : '<button disabled>No subtitles</button>',
      ].join('');
      ccBtn.parentElement.appendChild(menu);
    }

    root.addEventListener('click', (event) => {
      const sub = event.target.closest('[data-sub]');
      if (sub) {
        applySubtitleChoice(media, sub.dataset.sub);
        closeMenu();
        return;
      }
      const rate = event.target.closest('[data-rate]');
      if (rate) {
        state.rate = Number(rate.dataset.rate);
        media.playbackRate = state.rate;
        media.defaultPlaybackRate = state.rate;
        closeMenu();
        return;
      }
      const button = event.target.closest('[data-vp]');
      if (!button) {
        closeMenu();
        return;
      }
      const act = button.dataset.vp;
      if (act !== 'speed') closeMenu();
      if (act === 'toggle') api.toggle();
      else if (act === 'back') api.seekBy(-10);
      else if (act === 'fwd') api.seekBy(10);
      else if (act === 'mute') api.toggleMute();
      else if (act === 'speed') openSpeedMenu();
      else if (act === 'cc') openSubMenu();
      else if (act === 'pip') {
        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        else media.requestPictureInPicture?.().catch(() => {});
      } else if (act === 'fs') toggleFullscreen();
      else if (act === 'prev') lbNav(-1);
      else if (act === 'next') lbNav(1);
    });

    let lastTap = { at: 0, x: 0 };
    let tapTimer = null;
    media.addEventListener('pointerup', (event) => {
      if (event.pointerType === 'mouse') return;
      const rect = media.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const now = Date.now();
      if (now - lastTap.at < 300 && Math.abs(x - lastTap.x) < 0.2 && (x < 0.4 || x > 0.6)) {
        clearTimeout(tapTimer);
        api.seekBy(x < 0.5 ? -10 : 10);
        lastTap = { at: now, x };
        return;
      }
      lastTap = { at: now, x };
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => toggleChrome(), 260);
    });
    media.addEventListener('click', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      if (matchMedia('(hover: none)').matches) return;
      api.toggle();
    });
    media.addEventListener('dblclick', (event) => {
      if (matchMedia('(hover: none)').matches) return;
      event.preventDefault();
      toggleFullscreen();
    });

    paint();
    syncPlay();
    return api;
  }

  // ---------------------------------------------------------------- mini player

  const MINI_POS_KEY = 'fs.mini.video.pos';

  function syncMediaSessionState(media) {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!media) {
      ms.playbackState = 'none';
      return;
    }
    ms.playbackState = media.paused || media.ended ? 'paused' : 'playing';
    if ('setPositionState' in ms && Number.isFinite(media.duration) && media.duration > 0) {
      try {
        ms.setPositionState({
          duration: media.duration,
          playbackRate: media.playbackRate || 1,
          position: Math.max(0, Math.min(media.currentTime, media.duration)),
        });
      } catch { /* ignore */ }
    }
  }

  function activeMedia() {
    return state.lb?.player?.media || state.mini?.media || null;
  }

  function updateMediaSession(entry, media) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: entry?.name || 'fileserve',
        artist: state.data?.root?.name || 'fileserve',
        album: 'fileserve',
        artwork: entry?.thumb
          ? [{ src: `${location.origin}${thumbUrl(entry)}`, sizes: '512x512', type: 'image/png' }]
          : [],
      });
    } catch { /* MediaMetadata unsupported */ }
    syncMediaSessionState(media);
  }

  function setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const action = (fn) => { const media = activeMedia(); if (media) fn(media); };
    const safe = (name, fn) => { try { ms.setActionHandler(name, fn); } catch { /* unsupported */ } };
    safe('play', () => action((media) => media.play().catch(() => {})));
    safe('pause', () => action((media) => media.pause()));
    const step = (delta) => {
      if (state.lb?.fromMini && state.mini) lbNav(delta);
      else if (state.mini?.kind === 'audio') miniStep(delta);
    };
    safe('previoustrack', () => step(-1));
    safe('nexttrack', () => step(1));
  }

  function createMiniMedia(entry, autoplay = false) {
    const tag = entry.kind === 'audio' ? 'audio' : 'video';
    const media = document.createElement(tag);
    media.className = 'vp-media';
    media.preload = 'metadata';
    media.playsInline = true;
    media.controls = false;
    media.removeAttribute('controls');
    media.setAttribute('playsinline', '');
    if (entry.kind === 'video' && entry.thumb) media.poster = thumbUrl(entry);
    media.src = rawUrl(entry.path);
    applyMediaDefaults(media);
    trackPlayback(media, entry);
    bindMiniMedia(media);
    if (autoplay) media.play().catch(() => {});
    return media;
  }

  function bindMiniMedia(media) {
    if (!media || media._fsMiniBound) return;
    media._fsMiniBound = true;
    const refresh = () => { if (state.mini?.media === media) updateMiniUI(); };
    const clearFailure = () => clearTimeout(media._fsFailTimer);
    media.addEventListener('timeupdate', refresh);
    for (const type of ['play', 'pause', 'loadedmetadata', 'durationchange', 'volumechange']) {
      media.addEventListener(type, refresh);
    }
    media.addEventListener('loadedmetadata', clearFailure);
    media.addEventListener('canplay', clearFailure);
    media.addEventListener('error', () => {
      clearFailure();
      miniMediaFailed(media);
    });
    media.addEventListener('ended', () => {
      const mini = state.mini;
      if (!mini || mini.media !== media || mini.error) return;
      if (mini.index < mini.list.length - 1) miniStep(1, { auto: true });
    });
    media.addEventListener('play', () => {
      if (state.mini?.kind === 'video' && state.mini.media === media) scheduleMiniControlsHide();
    });
    media.addEventListener('pause', () => {
      if (state.mini?.kind === 'video' && state.mini.media === media) showMiniVideoControls(false);
    });
    media._fsFailTimer = setTimeout(() => {
      if (state.mini?.media !== media || miniErrorFor(media)) return;
      if (!Number.isFinite(media.duration) || media.duration === 0) miniMediaFailed(media);
    }, 8000);
  }

  function miniErrorFor(media) {
    return Boolean(state.mini && state.mini.media === media && state.mini.error);
  }

  function miniMediaFailed(media) {
    const mini = state.mini;
    if (!mini || mini.media !== media || mini.error) return;
    mini.error = "Can't play this file";
    clearTimeout(media._fsFailTimer);
    renderMini();
    if (mini.auto && mini.index < mini.list.length - 1) {
      setTimeout(() => {
        if (state.mini === mini && mini.index < mini.list.length - 1) miniStep(1, { auto: true });
      }, 500);
    }
  }

  function videoQueue(entry) {
    const pool = state.list.filter((item) => !item.dir && item.view && item.kind === 'video');
    const index = pool.findIndex((item) => item.path === entry.path);
    return index < 0 ? { list: [entry], index: 0 } : { list: pool, index };
  }

  function audioQueue(entry) {
    const pool = state.list.filter((item) => !item.dir && item.view && item.kind === 'audio');
    const index = pool.findIndex((item) => item.path === entry.path);
    return index < 0 ? { list: [entry], index: 0 } : { list: pool, index };
  }

  function openAudioMini(entry) {
    if (!entry || entry.kind !== 'audio') return;
    if (state.mini?.kind === 'audio' && state.mini.entry.path === entry.path) {
      if (state.mini.media.paused) state.mini.media.play().catch(() => {});
      return;
    }
    closeMini();
    const { list, index } = audioQueue(entry);
    const media = createMiniMedia(entry, true);
    state.mini = { kind: 'audio', entry, list, index, media, side: 'right', vside: 'bottom' };
    renderMini();
    updateMediaSession(entry, media);
    syncMediaSessionState(media);
  }

  function renderMini() {
    const mini = state.mini;
    if (!mini) {
      el.mini.hidden = true;
      el.mini.innerHTML = '';
      el.mini.className = 'mini';
      document.body.classList.remove('mini-open');
      return;
    }
    document.body.classList.add('mini-open');
    el.mini.hidden = false;
    el.mini.onpointerdown = (event) => {
      if (!event.target.closest('input, button, a, select, textarea')) el.mini.focus({ preventScroll: true });
    };
    el.mini.style.left = '';
    el.mini.style.top = '';
    el.mini.style.right = '';
    el.mini.style.bottom = '';
    bindMiniMedia(mini.media);
    if (mini.media?.error && !mini.error) mini.error = "Can't play this file";

    if (mini.error) {
      const name = esc(mini.entry.name);
      const cover = `${glyph(mini.kind === 'video' ? 'video' : 'audio')}${mini.entry.thumb ? `<img src="${thumbUrl(mini.entry)}" alt="" onerror="this.remove()">` : ''}`;
      el.mini.className = 'mini audio failed';
      el.mini.innerHTML = `<div class="mini-audio">
        <div class="mini-top">
          <span class="mini-cover">${cover}</span>
          <span class="mini-text">
            <span class="mini-name" title="${name}">${name}</span>
            <span class="mini-sub">${mini.kind === 'video' ? 'Video' : 'Audio'} · ${mini.index + 1} of ${mini.list.length}</span>
          </span>
          <button type="button" class="mini-icon" data-mini="close" aria-label="Close player" title="Close">${I.x}</button>
        </div>
        <div class="mini-error">
          <span class="mini-error-msg">Can't play this file</span>
          <a class="mini-dl" href="${rawUrl(mini.entry.path)}?download=1" download>Download</a>
          ${mini.index < mini.list.length - 1 ? `<button type="button" class="mini-dl" data-mini="next">Next</button>` : ''}
        </div>
      </div>`;
      return;
    }

    if (mini.kind === 'audio') {
      const name = esc(mini.entry.name);
      const cover = `${glyph('audio')}${mini.entry.thumb ? `<img src="${thumbUrl(mini.entry)}" alt="" onerror="this.remove()">` : ''}`;
      el.mini.className = 'mini audio';
      el.mini.innerHTML = `<div class="mini-audio">
        <div class="mini-top">
          <button type="button" class="mini-cover" data-mini="expand" aria-label="Expand player" title="Expand">${cover}</button>
          <span class="mini-text">
            <span class="mini-name" title="${name}">${name}</span>
            <span class="mini-sub">Audio · ${mini.index + 1} of ${mini.list.length}</span>
          </span>
          <button type="button" class="mini-icon" data-mini="expand" aria-label="Expand player" title="Expand">${I.expand}</button>
          <button type="button" class="mini-icon" data-mini="close" aria-label="Close player" title="Close">${I.x}</button>
        </div>
        <div class="mini-bottom">
          <button type="button" class="mini-icon" data-mini="prev" aria-label="Previous track" title="Previous">${P.prev}</button>
          <button type="button" class="mini-icon mini-play" data-mini="toggle" aria-label="Play" title="Play">${P.play}</button>
          <button type="button" class="mini-icon" data-mini="next" aria-label="Next track" title="Next">${P.next}</button>
          <input class="mini-seek" type="range" min="0" max="0" step="0.05" value="0" aria-label="Seek">
          <span class="mini-time">0:00 / 0:00</span>
          <span class="mini-vol">
            <button type="button" class="mini-icon" data-mini="mute" aria-label="Mute" title="Mute">${P.volume}</button>
            <input class="mini-volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
          </span>
        </div>
      </div>`;
      el.mini.appendChild(mini.media);
    } else {
      const name = esc(mini.entry.name);
      el.mini.className = `mini video${mini.media.paused ? ' controls-open' : ''}`;
      el.mini.innerHTML = `<div class="mini-video-wrap">
        <div class="mini-video-controls" role="group" aria-label="Video controls">
          <div class="mini-video-seekrow">
            <span class="mini-vname" title="${name}">${name}</span>
            <input class="mini-vseek" type="range" min="0" max="0" step="0.05" value="0" aria-label="Seek">
            <span class="mini-vtime">0:00 / 0:00</span>
          </div>
          <div class="mini-video-buttons">
            <button type="button" class="mini-icon" data-mini="prev" aria-label="Previous video" title="Previous">${P.prev}</button>
            <button type="button" class="mini-icon mini-play" data-mini="toggle" aria-label="Play" title="Play">${P.play}</button>
            <button type="button" class="mini-icon" data-mini="next" aria-label="Next video" title="Next">${P.next}</button>
            <button type="button" class="mini-icon" data-mini="expand" aria-label="Expand player" title="Expand">${I.expand}</button>
            <button type="button" class="mini-icon" data-mini="close" aria-label="Close player" title="Close">${I.x}</button>
            <span class="mini-vspacer"></span>
            <span class="mini-video-vol">
              <button type="button" class="mini-icon" data-mini="mute" aria-label="Mute" title="Mute">${P.volume}</button>
              <input class="mini-vseek mini-vvol" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
            </span>
          </div>
        </div>
      </div>`;
      $('.mini-video-wrap', el.mini).prepend(mini.media);
      mini.side = mini.side || readMiniPos().side;
      mini.vside = mini.vside || readMiniPos().vside;
      placeMiniVideo();
      if (!mini.media.paused) scheduleMiniControlsHide();
    }
    updateMiniUI();
  }

  function updateMiniUI() {
    const mini = state.mini;
    if (!mini) return;
    const media = mini.media;
    const duration = Number.isFinite(media.duration) ? media.duration : 0;
    if (mini.error) {
      syncMediaSessionState(media);
      return;
    }
    const seek = $('.mini-seek', el.mini);
    if (seek) {
      seek.max = String(Math.max(0, duration));
      seek.value = String(Math.max(0, Math.min(media.currentTime || 0, duration || 0)));
    }
    const time = $('.mini-time', el.mini);
    if (time) time.textContent = `${clock(media.currentTime)} / ${clock(duration)}`;
    const prev = $('[data-mini="prev"]', el.mini);
    if (prev) prev.disabled = mini.index <= 0;
    const next = $('[data-mini="next"]', el.mini);
    if (next) next.disabled = mini.index >= mini.list.length - 1;
    const vseek = $('.mini-vseek', el.mini);
    if (vseek) {
      vseek.max = String(Math.max(0, duration));
      vseek.value = String(Math.max(0, Math.min(media.currentTime || 0, duration || 0)));
    }
    const vtime = $('.mini-vtime', el.mini);
    if (vtime) vtime.textContent = `${clock(media.currentTime)} / ${clock(duration)}`;
    const play = $('[data-mini="toggle"]', el.mini);
    if (play) {
      play.innerHTML = media.paused ? P.play : P.pause;
      play.setAttribute('aria-label', media.paused ? 'Play' : 'Pause');
      play.title = media.paused ? 'Play' : 'Pause';
    }
    for (const volume of $$('.mini-volume, .mini-vvol', el.mini)) {
      volume.value = String(media.muted ? 0 : media.volume);
    }
    for (const mute of $$('[data-mini="mute"]', el.mini)) {
      mute.innerHTML = media.muted || media.volume === 0 ? P.muted : P.volume;
    }
    syncMediaSessionState(media);
  }

  function miniSeekBy(delta) {
    const mini = state.mini;
    if (!mini?.media || mini.error) return;
    const media = mini.media;
    const d = Number.isFinite(media.duration) ? media.duration : 0;
    media.currentTime = Math.max(0, Math.min(d || Infinity, (media.currentTime || 0) + delta));
    flashMiniSeek(delta);
    updateMiniUI();
  }

  function flashMiniSeek(delta) {
    if (!state.mini) return;
    let flash = $('.mini-flash', el.mini);
    if (!flash) {
      flash = document.createElement('div');
      flash.className = 'mini-flash';
      flash.setAttribute('aria-hidden', 'true');
      el.mini.appendChild(flash);
    }
    flash.textContent = delta < 0 ? '−10 s' : '+10 s';
    flash.classList.remove('show');
    void flash.offsetWidth;
    flash.classList.add('show');
    clearTimeout(flash._timer);
    flash._timer = setTimeout(() => flash.classList.remove('show'), 650);
  }

  function toggleMiniPlay() {
    const media = state.mini?.media;
    if (!media) return;
    if (media.paused || media.ended) {
      if (media.ended) media.currentTime = 0;
      media.play().catch(() => {});
    } else {
      media.pause();
    }
  }

  function toggleMiniMute() {
    const media = state.mini?.media;
    if (!media) return;
    if (media.muted || media.volume === 0) {
      media.muted = false;
      if (media.volume === 0) media.volume = 0.6;
    } else {
      media.muted = true;
    }
    updateMiniUI();
  }

  function miniStep(delta, { auto = false } = {}) {
    const mini = state.mini;
    if (!mini) return;
    const next = mini.index + delta;
    if (next < 0 || next >= mini.list.length) return;
    const wasPlaying = auto || (!mini.media.paused && !mini.media.ended);
    const entry = mini.list[next];
    const old = mini.media;
    old.pause();
    old.removeAttribute('src');
    old.load();
    const media = createMiniMedia(entry, wasPlaying);
    mini.entry = entry;
    mini.index = next;
    mini.media = media;
    mini.error = null;
    mini.auto = auto;
    bindMiniMedia(media);
    renderMini();
    if (wasPlaying) media.play().catch(() => {});
    updateMediaSession(entry, media);
  }

  function closeMini() {
    if (!state.mini) return;
    const media = state.mini.media;
    if (media) {
      media.pause();
      media.removeAttribute('src');
      media.load();
      media._fsTrackKey = null;
    }
    state.mini = null;
    el.mini.hidden = true;
    el.mini.innerHTML = '';
    el.mini.className = 'mini';
    el.mini.style.left = '';
    el.mini.style.top = '';
    document.body.classList.remove('mini-open');
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.metadata = null; } catch { /* ignore */ }
      navigator.mediaSession.playbackState = 'none';
    }
  }

  function readMiniPos() {
    try {
      const parsed = JSON.parse(store.get(MINI_POS_KEY) || 'null');
      if (parsed && ['left', 'right'].includes(parsed.side) && ['top', 'bottom'].includes(parsed.vside)) {
        return parsed;
      }
    } catch { /* ignore */ }
    return { side: 'right', vside: 'bottom' };
  }

  function placeMiniVideo() {
    if (!state.mini || state.mini.kind !== 'video') return;
    const rect = el.mini.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pad = 14;
    const topbarH = $('.topbar')?.getBoundingClientRect().height || 64;
    const statusH = $('.statusbar')?.getBoundingClientRect().height || 37;
    const left = state.mini.side === 'left' ? pad : Math.max(pad, innerWidth - rect.width - pad);
    const top = state.mini.vside === 'top'
      ? topbarH + pad
      : Math.max(topbarH + pad, innerHeight - statusH - rect.height - pad);
    el.mini.style.left = `${Math.round(left)}px`;
    el.mini.style.top = `${Math.round(top)}px`;
    el.mini.style.right = 'auto';
    el.mini.style.bottom = 'auto';
  }

  function expandMini() {
    if (!state.mini) return;
    if (state.lb) return;
    const mini = state.mini;
    openLightbox(mini.entry, {
      list: mini.list,
      index: mini.index,
      fromMini: true,
      media: mini.media,
    });
  }

  function minimizeLightbox({ fromPop = false } = {}) {
    if (!state.lb) return;
    const entry = state.lb.list[state.lb.index];
    const media = state.lb.player?.media;
    if (!media || (entry.kind !== 'audio' && entry.kind !== 'video')) return;
    const wasPlaying = !media.paused && !media.ended;
    state.lb.saveMedia?.();

    if (state.mini && state.mini.media !== media) closeMini();

    if (entry.kind === 'audio') {
      state.mini = {
        kind: 'audio',
        entry,
        list: state.lb.list,
        index: state.lb.index,
        media,
        side: 'right',
        vside: 'bottom',
      };
    } else {
      const pos = readMiniPos();
      const queue = state.mini && state.mini.media === media
        ? { list: state.mini.list, index: state.mini.index }
        : videoQueue(entry);
      state.mini = {
        kind: 'video',
        entry,
        list: queue.list,
        index: queue.index,
        media,
        side: pos.side,
        vside: pos.vside,
        auto: false,
      };
    }

    closeLightbox({ fromPop, keepMedia: true });
    renderMini();
    if (wasPlaying) media.play().catch(() => {});
    updateMediaSession(entry, media);
  }

  function showMiniVideoControls(autoHide = true) {
    if (state.mini?.kind !== 'video') return;
    el.mini.classList.add('controls-open');
    clearTimeout(state.mini.controlsTimer);
    if (autoHide && !state.mini.media.paused) {
      state.mini.controlsTimer = setTimeout(() => {
        if (state.mini?.kind === 'video' && !state.mini.media.paused) el.mini.classList.remove('controls-open');
      }, 2600);
    }
  }

  function scheduleMiniControlsHide() {
    if (state.mini?.kind !== 'video') return;
    clearTimeout(state.mini.controlsTimer);
    state.mini.controlsTimer = setTimeout(() => {
      if (state.mini?.kind === 'video' && !state.mini.media.paused) el.mini.classList.remove('controls-open');
    }, 2600);
  }

  function bindMiniEvents() {
    el.mini.addEventListener('click', (event) => {
      const button = event.target.closest('[data-mini]');
      if (!button) return;
      const act = button.dataset.mini;
      if (act === 'toggle') toggleMiniPlay();
      else if (act === 'prev') miniStep(-1);
      else if (act === 'next') miniStep(1);
      else if (act === 'expand') expandMini();
      else if (act === 'close') closeMini();
      else if (act === 'mute') {
        const media = state.mini?.media;
        if (media) {
          media.muted = !media.muted;
          if (!media.muted && media.volume === 0) media.volume = 0.6;
          rememberVolume(media);
        }
      }
    });

    el.mini.addEventListener('input', (event) => {
      const media = state.mini?.media;
      if (!media) return;
      if (event.target.classList.contains('mini-volume') || event.target.classList.contains('mini-vvol')) {
        media.volume = Number(event.target.value);
        media.muted = media.volume === 0;
        rememberVolume(media);
      } else if (event.target.classList.contains('mini-seek') || event.target.classList.contains('mini-vseek')) {
        media.currentTime = Number(event.target.value) || 0;
        updateMiniUI();
      }
    });

    let drag = null;
    let lastTap = 0;
    let tapTimer = 0;

    el.mini.addEventListener('pointerdown', (event) => {
      if (state.mini?.kind !== 'video' || event.button !== 0) return;
      if (event.target.closest('button, input')) return;
      const rect = el.mini.getBoundingClientRect();
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: rect.left,
        top: rect.top,
        moved: false,
      };
      el.mini.classList.add('dragging');
      try { el.mini.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    });

    el.mini.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      const rect = el.mini.getBoundingClientRect();
      const topbarH = $('.topbar')?.getBoundingClientRect().height || 64;
      const statusH = $('.statusbar')?.getBoundingClientRect().height || 37;
      const left = Math.max(12, Math.min(innerWidth - rect.width - 12, drag.left + dx));
      const top = Math.max(topbarH + 12, Math.min(innerHeight - statusH - rect.height - 12, drag.top + dy));
      el.mini.style.left = `${Math.round(left)}px`;
      el.mini.style.top = `${Math.round(top)}px`;
      event.preventDefault();
    });

    const endDrag = (event) => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      el.mini.classList.remove('dragging');
      if (!moved) {
        if (state.mini?.kind !== 'video') return;
        if (event?.pointerType === 'touch') {
          const now = Date.now();
          if (now - lastTap < 320) {
            clearTimeout(tapTimer);
            lastTap = 0;
            expandMini();
          } else {
            lastTap = now;
            clearTimeout(tapTimer);
            tapTimer = setTimeout(() => {
              lastTap = 0;
              showMiniVideoControls(true);
            }, 260);
          }
        } else {
          toggleMiniPlay();
          showMiniVideoControls(true);
        }
        return;
      }
      const rect = el.mini.getBoundingClientRect();
      const topbarH = $('.topbar')?.getBoundingClientRect().height || 64;
      const statusH = $('.statusbar')?.getBoundingClientRect().height || 37;
      state.mini.side = rect.left + rect.width / 2 < innerWidth / 2 ? 'left' : 'right';
      const middle = topbarH + (innerHeight - statusH - topbarH) / 2;
      state.mini.vside = rect.top + rect.height / 2 < middle ? 'top' : 'bottom';
      store.set(MINI_POS_KEY, JSON.stringify({ side: state.mini.side, vside: state.mini.vside }));
      placeMiniVideo();
    };
    el.mini.addEventListener('pointerup', endDrag);
    el.mini.addEventListener('pointercancel', endDrag);

    el.mini.addEventListener('dblclick', (event) => {
      if (state.mini?.kind === 'video' && !event.target.closest('button')) expandMini();
    });
    el.mini.addEventListener('pointermove', () => {
      if (state.mini?.kind === 'video') {
        showMiniVideoControls(true);
      }
    });
  }

  // ---------------------------------------------------------------- full screen & idle chrome

  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const isFullscreen = () => Boolean(state.pseudoFs || (fullscreenElement() && fullscreenElement() === el.lb));

  function toggleFullscreen() {
    if (!state.lb) return;
    if (fullscreenElement()) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
      return;
    }
    if (state.pseudoFs) {
      state.pseudoFs = false;
      syncFullscreen();
      return;
    }
    const request = el.lb.requestFullscreen || el.lb.webkitRequestFullscreen;
    if (!request) {
      state.pseudoFs = true;
      syncFullscreen();
      return;
    }
    const result = request.call(el.lb, { navigationUI: 'hide' });
    result?.catch?.(() => { state.pseudoFs = true; syncFullscreen(); });
  }

  function syncFullscreen() {
    const on = isFullscreen();
    if (!on && el.lb.classList.contains('lb-fs')) state.fsExitAt = Date.now();
    el.lb.classList.toggle('lb-fs', on);
    for (const button of $$('[data-vp="fs"], [data-lb="fs"]', el.lb)) {
      button.innerHTML = on ? P.exitFullscreen : P.fullscreen;
      button.title = on ? 'Exit full screen (f)' : 'Full screen (f)';
    }
    if (on && fullscreenElement()) {
      const video = $('video.vp-media', el.lb);
      const landscape = video && video.videoWidth >= video.videoHeight;
      if (landscape && matchMedia('(hover: none)').matches) screen.orientation?.lock?.('landscape').catch(() => {});
    } else {
      try { screen.orientation?.unlock?.(); } catch { /* not locked */ }
    }
    pokeChrome();
  }

  function chromeShouldIdle() {
    if (!state.lb) return false;
    if ($('.vp-menu', el.lb)) return false;
    const media = state.lb.player?.media;
    const playingVideo = media && media.tagName === 'VIDEO' && !media.paused && !media.ended;
    return Boolean(playingVideo || isFullscreen());
  }

  function pokeChrome() {
    if (!state.lb) return;
    el.lb.classList.remove('idle');
    clearTimeout(state.idleTimer);
    state.idleTimer = setTimeout(() => {
      if (chromeShouldIdle() && !state.overChrome) el.lb.classList.add('idle');
    }, 2600);
  }

  function toggleChrome() {
    if (el.lb.classList.contains('idle') || !chromeShouldIdle()) pokeChrome();
    else {
      clearTimeout(state.idleTimer);
      el.lb.classList.add('idle');
    }
  }

  // ---------------------------------------------------------------- viewer

  function openLightbox(entry, opts = {}) {
    if (state.mini?.kind === 'video' && !opts.fromMini) state.mini.media.pause();
    let list = opts.list;
    let index = Number.isInteger(opts.index) ? opts.index : -1;
    if (!list) {
      list = state.list.filter((item) => !item.dir && item.view);
      index = list.findIndex((item) => item.path === entry.path);
    }
    if (index < 0 || index >= list.length) index = list.findIndex((item) => item.path === entry.path);
    if (index < 0) return;
    state.lb = {
      list,
      index,
      info: false,
      lbId: pushOverlayEntry(),
      fromMini: Boolean(opts.fromMini),
      carryMedia: opts.media || null,
    };
    renderLightbox();
    el.lb.hidden = false;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('lb-open');
  }

  function closeLightbox({ fromPop = false, keepMedia = false } = {}) {
    if (!state.lb) return;
    if (!keepMedia && state.lb.fromMini) {
      minimizeLightbox({ fromPop });
      return;
    }
    const overlayId = state.lb.lbId;
    state.lb.saveMedia?.();
    if (!keepMedia) releaseMedia();
    const played = state.lb.list.filter((e) => e.kind === 'video' || e.kind === 'audio');
    state.lb = null;
    clearTimeout(state.idleTimer);
    state.pseudoFs = false;
    if (fullscreenElement()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    el.lb.classList.remove('lb-fs', 'idle', 'lb-doc', 'lb-video');
    refreshWatchBars(played);
    el.lb.hidden = true;
    el.lb.innerHTML = '';
    document.body.classList.remove('lb-open');
    el.lb.classList.remove('info-open');
    document.body.style.overflow = state.closeModal || state.detailsSheet ? 'hidden' : '';
    if (!fromPop) consumeOverlay(overlayId);
  }

  function toggleInfo({ fromPop = false } = {}) {
    if (!state.lb) return;
    state.lb.info = !state.lb.info;
    if (state.lb.info) {
      state.lb.infoId = pushOverlayEntry();
    } else {
      const id = state.lb.infoId;
      state.lb.infoId = null;
      if (!fromPop) consumeOverlay(id);
    }
    el.lb.classList.toggle('info-open', state.lb.info);
    const button = el.lb.querySelector('[data-lb="info"]');
    if (button) {
      button.classList.toggle('active', state.lb.info);
      button.setAttribute('aria-pressed', String(state.lb.info));
    }
  }

  function releaseMedia() {
    const media = state.lb?.player?.media;
    if (!media) return;
    media.pause();
    media.removeAttribute('src');
    media.load();
    state.lb.player = null;
  }

  function lbNav(delta) {
    if (!state.lb) return;
    const next = state.lb.index + delta;
    if (next < 0 || next >= state.lb.list.length) return;
    if (state.lb.fromMini && state.mini) {
      state.lb.saveMedia?.();
      state.lb.saveMedia = null;
      const old = state.mini.media;
      if (old) {
        old.pause();
        old.removeAttribute('src');
        old.load();
        old._fsTrackKey = null;
      }
      state.lb.index = next;
      state.lb.carryMedia = null;
      state.mini = {
        kind: state.lb.list[next].kind,
        entry: state.lb.list[next],
        list: state.lb.list,
        index: next,
        media: null,
        side: 'right',
        vside: 'bottom',
      };
      renderLightbox();
      return;
    }
    state.lb.saveMedia?.();
    state.lb.saveMedia = null;
    releaseMedia();
    state.lb.index = next;
    renderLightbox();
  }

  function renderLightbox() {
    const { list, index } = state.lb;
    const entry = list[index];
    const kind = entry.kind;
    const raw = rawUrl(entry.path);
    if (state.mini && !state.lb.fromMini && (kind === 'audio' || kind === 'video')) {
      state.mini.media.pause();
    }
    let media = '';

    let origBtn = '';
    if (kind === 'image') {
      const animated = /^(gif|webp|apng)$/i.test(entry.ext || '');
      const usePreview = !isSvg(entry) && entry.thumb
        && entry.size > (animated ? ANIMATED_OVER : PREVIEW_OVER);
      const src = usePreview ? previewUrl(entry) : raw;
      media = `<img class="lb-img ${isSvg(entry) ? 'lb-svg' : ''}" src="${src}" alt="${esc(entry.name)}">`;
      if (usePreview) {
        origBtn = `<button class="act lb-orig" data-lb="orig" title="Load the original (${esc(fmtSize(entry.size))})">${animated ? 'Play original' : 'Original'} · ${esc(fmtSize(entry.size))}</button>`;
      }
    } else if (isHtml(entry)) {
      media = `<iframe class="lb-html" src="${raw}" title="${esc(entry.name)}" sandbox="allow-scripts allow-popups allow-forms" referrerpolicy="no-referrer"></iframe>`;
    } else if (kind === 'video' || kind === 'audio') {
      media = playerHtml(entry, { hasPrev: index > 0, hasNext: index < list.length - 1, media: state.lb.carryMedia });
    } else if (kind === 'pdf') {
      media = `<iframe class="lb-pdf" src="${raw}" title="${esc(entry.name)}"></iframe>`;
    } else {
      media = '<pre class="lb-text">Loading…</pre>';
    }

    el.lb.innerHTML = `
      <div class="lb-stage">
        <div class="lb-top">
          <button class="act lb-back" data-lb="close" title="Close (Esc or Back)" aria-label="Close preview">${I.chevronLeft}</button>
          <span class="lb-kind">${esc(badgeLabel(entry))}</span>
          <span class="lb-name" title="${esc(entry.name)}">${esc(entry.name)}</span>
          <div class="lb-tools">
            ${canEditText(entry) ? `<button class="act" data-lb="edit" title="Edit (text file)" aria-label="Edit file">${I.rename}</button>` : ''}
            ${kind === 'video' || kind === 'audio' ? `<button class="act" data-lb="min" title="Minimize player" aria-label="Minimize">${I.minimize}</button>` : ''}
            ${origBtn}
            <button class="act" data-lb="fs" title="${isFullscreen() ? 'Exit full screen' : 'Full screen'} (f)" aria-label="Full screen">${isFullscreen() ? P.exitFullscreen : P.fullscreen}</button>
            <button class="act ${state.lb.info ? 'active' : ''}" data-lb="info" title="Details (i)" aria-label="Toggle details" aria-pressed="${state.lb.info ? 'true' : 'false'}">${I.info}</button>
            <button class="act" data-act="download" title="Download" aria-label="Download">${I.download}</button>
            <button class="act" data-act="open" title="Open in new tab" aria-label="Open in new tab">${I.external}</button>
          </div>
        </div>
        <div class="lb-media">${media}</div>
        <button class="lb-nav lb-prev" data-lb="prev" ${index === 0 ? 'disabled' : ''} aria-label="Previous file">${I.chevronLeft}</button>
        <button class="lb-nav lb-next" data-lb="next" ${index === list.length - 1 ? 'disabled' : ''} aria-label="Next file">${I.chevronRight}</button>
      </div>
      <aside class="lb-info">
        <h2>${esc(entry.name)}</h2>
        <p class="lb-sub">/${esc(entry.path)}</p>
        <div class="info-grid" id="lbInfo"></div>
        <div class="lb-actions">
          <button class="btn primary" data-act="download">${I.download}<span>Download</span></button>
          <button class="btn" data-act="open">${I.external}<span>Open in new tab</span></button>
        </div>
      </aside>`;

    el.lb.classList.toggle('info-open', Boolean(state.lb.info));
    el.lb.classList.toggle('lb-doc', docKind(entry));
    el.lb.classList.toggle('lb-video', entry.kind === 'video');

    fillInfo(entry, $('#lbInfo', el.lb));

    const playerRoot = $('.vp', el.lb);
    const carry = state.lb.carryMedia;
    if (playerRoot && carry) {
      const wasPlaying = !carry.paused && !carry.ended;
      playerRoot.insertBefore(carry, $('.vp-spinner', playerRoot));
      state.lb.carryMedia = null;
      if (wasPlaying) carry.play().catch(() => {});
    }
    state.lb.player = playerRoot ? mountPlayer(playerRoot) : null;
    if (state.lb.player) {
      const mediaEl = state.lb.player.media;
      trackPlayback(mediaEl, entry);
      bindMiniMedia(mediaEl);
      if (state.lb.fromMini && state.mini) {
        state.mini.media = mediaEl;
        state.mini.entry = entry;
        state.mini.list = state.lb.list;
        state.mini.index = state.lb.index;
        state.mini.kind = entry.kind;
        updateMediaSession(entry, mediaEl);
      }
      if (kind === 'video') loadSubtitles(mediaEl, entry);
      if (kind === 'audio' || kind === 'video') {
        const root = $(kind === 'audio' ? '.vp.audio' : '.vp.video', el.lb);
        if (root) watchMediaFailure(mediaEl, root);
      }
    }
    pokeChrome();

    if ((kind === 'text' || kind === 'code') && !isHtml(entry)) {
      const pre = el.lb.querySelector('.lb-text');
      apiFetch(`/_api/text?path=${encodeURIComponent(entry.path)}`)
        .then((res) => {
          if (!res.ok) throw new Error('Could not read this file');
          return res.text();
        })
        .then((text) => {
          if (!state.lb || state.lb.list[state.lb.index]?.path !== entry.path) return;
          pre.textContent = text || '(empty file)';
        })
        .catch((err) => {
          pre.textContent = err.message;
          pre.classList.add('failed');
        });
    }
  }

  function fillInfo(entry, box) {
    if (!box) return;
    let html = infoRow('Type', entry.mime || entry.kind);
    html += infoRow('Size', fmtSize(entry.size));
    html += infoRow('Modified', fmtDateFull(entry.mtime));
    html += infoRow('Created', fmtDateFull(entry.created));
    box.innerHTML = html;
    appendMediaRows(box, entry, () => Boolean(state.lb && state.lb.list[state.lb.index]?.path === entry.path));
  }

  // ---------------------------------------------------------------- toasts

  function toast(message, kind = '') {
    const node = document.createElement('div');
    node.className = `toast ${kind}`.trim();
    node.textContent = message;
    el.toasts.appendChild(node);
    while (el.toasts.children.length > 4) el.toasts.firstElementChild.remove();
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 220);
    }, 3400);
  }

  // ---------------------------------------------------------------- overlay history

  const overlays = [];
  let overlaySeq = 0;

  function pushOverlayEntry() {
    const id = ++overlaySeq;
    history.pushState({ ...(history.state || {}), overlay: true, overlayId: id }, '', location.href);
    overlays.push(id);
    return id;
  }

  function consumeOverlay(id) {
    const index = id ? overlays.lastIndexOf(id) : overlays.length - 1;
    if (index < 0) return;
    const drop = overlays.length - index;
    const top = overlays[overlays.length - 1];
    overlays.length = index;
    if (history.state?.overlayId !== top) return;
    state.ignorePop = true;
    history.go(-drop);
  }

  // ---------------------------------------------------------------- stop & wipe

  function stopServer() {
    if (!can('stop')) return;
    openDialog({
      title: 'Stop the server?',
      body: 'fileserve will exit and this page will stop working. Start it again from the terminal when you need it.',
      confirm: 'Stop server',
      cancel: 'Keep running',
      danger: true,
      onConfirm: async () => {
        const res = await fetch('/_api/stop', {
          method: 'POST',
          headers: { 'X-Stop-Token': state.token },
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'The server refused to stop');
        }
        showStopped();
      },
    });
  }

  function wipeFolder() {
    if (!can('wipe')) return;
    const name = state.data?.root?.name || '';
    if (!name) return;
    openDialog({
      title: 'Delete everything in this folder?',
      body: `Every file and subfolder inside <code>${esc(name)}</code> will be deleted permanently, hidden files included. The folder itself stays. <strong>This cannot be undone.</strong><br><br>Type <code>${esc(name)}</code> to confirm.`,
      confirm: 'Delete everything',
      cancel: 'Cancel',
      danger: true,
      input: { placeholder: name, label: `Type ${name} to confirm` },
      onConfirm: async (dialog) => {
        const value = dialog.input.value.trim();
        if (value !== name) throw new Error('The name does not match');
        const res = await fetch('/_api/wipe', {
          method: 'POST',
          headers: { 'X-Stop-Token': state.token, 'X-Confirm-Name': encodeURIComponent(value) },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.failed?.length
            ? `${data.removed} deleted, ${data.failed.length} could not be: ${data.failed[0]}`
            : (data.error || 'The server refused'));
        }
        toast(`Deleted ${data.removed} item${data.removed === 1 ? '' : 's'}`, 'ok');
        await load('', { push: true });
      },
    });
  }

  function bindPowerButton() {
    const btn = el.stopBtn;
    let timer = null;
    let fired = false;
    const cancel = () => {
      clearTimeout(timer);
      timer = null;
      btn.classList.remove('pressing');
    };
    btn.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !can('wipe')) return;
      fired = false;
      btn.classList.add('pressing');
      timer = setTimeout(() => {
        fired = true;
        cancel();
        navigator.vibrate?.(30);
        wipeFolder();
      }, 800);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(type, cancel);
    btn.addEventListener('contextmenu', (event) => event.preventDefault());
    btn.addEventListener('click', (event) => {
      if (fired) { fired = false; event.preventDefault(); return; }
      stopServer();
    });
  }

  function showStopped() {
    state.stopped = true;
    el.lb.hidden = true;
    el.modal.hidden = true;
    el.stopped.hidden = false;
    el.app.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    el.statusDot.classList.add('off');
    document.title = 'Stopped · fileserve';
  }

  // ---------------------------------------------------------------- view controls

  function setView(view) {
    state.view = view === 'list' ? 'list' : 'grid';
    store.set('fs.view', state.view);
    render();
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('fs.theme', next);
    updateThemeIcon();
  }

  function updateThemeIcon() {
    const theme = document.documentElement.dataset.theme;
    el.themeBtn.innerHTML = theme === 'dark' ? I.moon : I.sun;
    el.themeBtn.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    el.themeBtn.setAttribute('aria-label', el.themeBtn.title);
  }

  async function refreshCurrent({ keepScroll = true, keepSelection = true } = {}) {
    const hadResults = Boolean(state.results);
    await load(state.path, { push: false, keepQuery: true, keepScroll, keepSelection });
    if (hadResults) await deepSearch({ silent: true, keepScroll });
  }

  function refresh() {
    el.refreshBtn.classList.add('spinning');
    setTimeout(() => el.refreshBtn.classList.remove('spinning'), 650);
    refreshCurrent({ keepScroll: true, keepSelection: true });
  }

  // ---------------------------------------------------------------- events

  function bind() {
    el.content.addEventListener('load', (event) => {
      const target = event.target;
      if (target.classList?.contains('thumbimg')) {
        target.classList.add('loaded');
        if (!target.classList.contains('blur')) target.closest('.thumb, .row-ic')?.classList.add('thumb-loaded');
      }
    }, true);

    el.content.addEventListener('error', (event) => {
      const target = event.target;
      if (target.classList?.contains('thumbimg')) {
        target.classList.add('broken');
        target.closest('.thumb, .row-ic')?.classList.remove('has-thumb');
      }
    }, true);

    el.content.addEventListener('click', (event) => {
      if (state.skipClick) {
        state.skipClick = false;
        event.preventDefault();
        return;
      }

      const clear = event.target.closest('[data-clear]');
      if (clear) { event.preventDefault(); clearFilters(); return; }

      const retry = event.target.closest('[data-retry]');
      if (retry) { event.preventDefault(); load(state.path, { push: false }); return; }

      const reveal = event.target.closest('[data-reveal]');
      if (reveal) {
        event.preventDefault();
        event.stopPropagation();
        load(reveal.dataset.reveal);
        return;
      }

      const target = event.target.closest('[data-idx]');
      const action = event.target.closest('[data-act]');
      if (!target) {
        if (!event.target.closest('button,a')) clearSelection();
        return;
      }
      const entry = state.list[Number(target.dataset.idx)];
      if (!entry) return;

      if (action?.dataset.act === 'menu') {
        event.preventDefault();
        event.stopPropagation();
        openEntryMenu(entry, { anchor: action });
        return;
      }

      if (action?.dataset.act === 'toggle') {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) rangeSelect(entry);
        else toggleSelect(entry);
        return;
      }

      // touch selection mode: taps toggle; elsewhere a tap always opens
      if (state.touchSelect) {
        event.preventDefault();
        toggleSelect(entry);
        return;
      }

      // power users: Ctrl/Cmd+click toggles selection without opening
      if (event.metaKey || event.ctrlKey) {
        event.preventDefault();
        toggleSelect(entry);
        return;
      }

      event.preventDefault();
      // a fast double click must not open the next item after the first opened one
      if (Date.now() - (state.openedAt || 0) < 350) return;
      openEntry(entry);
    });

    el.content.addEventListener('contextmenu', (event) => {
      const target = event.target.closest('[data-idx]');
      if (!target) return;
      event.preventDefault();
      const entry = state.list[Number(target.dataset.idx)];
      if (!entry) return;
      openEntryMenu(entry, { x: event.clientX, y: event.clientY });
    });

    el.content.addEventListener('keydown', (event) => {
      if (event.target.closest('button')) return;
      const target = event.target.closest('[data-idx]');
      if (!target) return;
      const entry = state.list[Number(target.dataset.idx)];
      if (!entry) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        openEntry(entry);
      } else if (event.key === ' ') {
        event.preventDefault();
        if (event.shiftKey) rangeSelect(entry);
        else if (event.metaKey || event.ctrlKey) toggleSelect(entry);
        else toggleSelect(entry);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const index = Number(target.dataset.idx);
        const next = state.list[event.key === 'ArrowDown' ? index + 1 : index - 1];
        if (!next) return;
        state.selection.clear();
        state.selection.add(next.path);
        state.anchor = next.path;
        afterSelectionChange();
        if (next) {
          const node = $(`[data-idx="${state.list.indexOf(next)}"]`, el.content);
          node?.focus({ preventScroll: true });
          node?.scrollIntoView({ block: 'nearest' });
        }
      }
    });

    // long press selects on touch, then taps toggle
    let press = null;
    const clearPress = () => {
      if (!press) return;
      clearTimeout(press.timer);
      press = null;
    };
    el.content.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' || event.button !== 0) return;
      const target = event.target.closest('[data-idx]');
      if (!target || event.target.closest('[data-act]')) return;
      const entry = state.list[Number(target.dataset.idx)];
      if (!entry) return;
      press = {
        x: event.clientX,
        y: event.clientY,
        timer: setTimeout(() => {
          if (!press) return;
          state.touchSelect = true;
          if (!state.selection.has(entry.path)) selectOnly(entry.path);
          state.skipClick = true;
          setTimeout(() => { state.skipClick = false; }, 500);
          navigator.vibrate?.(18);
          press = null;
        }, 520),
      };
    });
    el.content.addEventListener('pointermove', (event) => {
      if (!press) return;
      if (Math.abs(event.clientX - press.x) > 10 || Math.abs(event.clientY - press.y) > 10) clearPress();
    });
    el.content.addEventListener('pointerup', clearPress);
    el.content.addEventListener('pointercancel', clearPress);

    el.crumbs.addEventListener('click', (event) => {
      const more = event.target.closest('#crumbMenu');
      if (more) {
        event.preventDefault();
        openCrumbMenu(more);
        return;
      }
      const link = event.target.closest('a[data-crumb]');
      if (!link) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      closeDetailsSheet();
      load(link.dataset.crumb);
    });

    el.searchNotice.addEventListener('click', (event) => {
      if (event.target.closest('[data-clear]')) clearFilters();
    });

    let searchTimer = null;
    el.q.addEventListener('input', () => {
      state.results = null;
      state.q = el.q.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 90);
    });

    el.q.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (el.q.value.trim().length >= 2) deepSearch();
        else render();
      }
    });

    el.viewSeg.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (button) setView(button.dataset.view);
    });

    el.detailsBtn.addEventListener('click', toggleDetails);
    el.themeBtn.addEventListener('click', toggleTheme);
    el.refreshBtn.addEventListener('click', refresh);
    el.accountBtn.addEventListener('click', openAccountMenu);
    el.newBtn.addEventListener('click', () => openNewMenu(el.newBtn));
    el.sortPill.addEventListener('click', (event) => {
      if (event.target.closest('.sort-arrow')) {
        state.desc = !state.desc;
        store.set('fs.desc', state.desc ? '1' : '0');
        render();
        return;
      }
      openSortMenu(el.sortPill);
    });

    el.chipRow.addEventListener('click', (event) => {
      const clear = event.target.closest('[data-chip-clear]');
      if (clear) {
        if (clear.dataset.chipClear === 'type') state.kinds.clear();
        if (clear.dataset.chipClear === 'modified') state.modified = '';
        render();
        return;
      }
      const main = event.target.closest('[data-chip]');
      if (!main) return;
      if (main.dataset.chip === 'type') openTypeMenu(main);
      else openModifiedMenu(main);
    });

    el.selBar.addEventListener('click', (event) => {
      const button = event.target.closest('[data-sel]');
      if (!button) return;
      const act = button.dataset.sel;
      if (act === 'clear') { state.touchSelect = false; clearSelection(); return; }
      if (act === 'more') { openSelectionMenu({ anchor: button }); return; }
      const entries = selectedEntries();
      if (!entries.length) return;
      if (act === 'download') downloadEntries(entries);
      else if (act === 'share') openShareDialog(entries);
      else if (act === 'move') openMoveDialog(entries);
      else if (act === 'delete') openDeleteDialog(entries);
      else if (act === 'copy') copyLink(entries);
    });

    el.details.addEventListener('click', (event) => {
      const section = event.target.closest('[data-dsec]');
      if (section) {
        const body = $('#detailsBody', el.details);
        const open = section.getAttribute('aria-expanded') !== 'true';
        section.setAttribute('aria-expanded', String(open));
        section.classList.toggle('collapsed', !open);
        if (body) body.hidden = !open;
        return;
      }
      if (event.target.closest('[data-details="close"]')) { closeDetails(); return; }
      const action = event.target.closest('[data-details]');
      const entries = selectedEntries();
      const entry = entries.length === 1 ? entries[0] : (entries.length ? null : folderEntry());
      if (action) {
        const act = action.dataset.details;
        if (act === 'share' && entry) openShareDialog([entry]);
        else if (act === 'download' && entry) downloadEntries([entry]);
        else if (act === 'copy' && entry) copyLink([entry]);
        return;
      }
      const loc = event.target.closest('[data-loc]');
      if (loc) {
        closeDetailsSheet();
        load(loc.dataset.loc);
      }
    });

    el.details.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeDetails();
    });

    el.sheetScrim.addEventListener('click', () => closeDetails());

    // bottom-sheet drag: slide down on the grab handle to close
    let sheetDrag = null;
    el.details.addEventListener('pointerdown', (event) => {
      if (!isPhone() || !event.target.closest('.sheet-grab')) return;
      sheetDrag = { y: event.clientY, offset: 0 };
      el.details.classList.add('dragging');
      el.details.setPointerCapture?.(event.pointerId);
    });
    el.details.addEventListener('pointermove', (event) => {
      if (!sheetDrag) return;
      sheetDrag.offset = Math.max(0, event.clientY - sheetDrag.y);
      el.details.style.transform = `translateY(${sheetDrag.offset}px)`;
    });
    const endSheetDrag = () => {
      if (!sheetDrag) return;
      const offset = sheetDrag.offset;
      sheetDrag = null;
      el.details.classList.remove('dragging');
      if (offset > 90) closeDetails();
      else el.details.style.transform = '';
    };
    el.details.addEventListener('pointerup', endSheetDrag);
    el.details.addEventListener('pointercancel', endSheetDrag);

    el.fileInput.addEventListener('change', () => {
      const files = Array.from(el.fileInput.files || []);
      el.fileInput.value = '';
      enqueueFiles(files, state.path);
    });
    el.folderInput.addEventListener('change', () => {
      const files = Array.from(el.folderInput.files || []);
      el.folderInput.value = '';
      enqueueFiles(files, state.path);
    });

    el.uploads.addEventListener('click', (event) => {
      if (event.target.closest('[data-up-collapse]')) {
        state.uploadsCollapsed = !state.uploadsCollapsed;
        renderUploads();
        return;
      }
      if (event.target.closest('[data-up-close]')) {
        state.uploads = [];
        state.uploadsOpen = false;
        renderUploads();
        return;
      }
      const cancel = event.target.closest('[data-up-cancel]');
      if (cancel) cancelUpload(Number(cancel.dataset.upCancel));
    });

    el.dropzone.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    });

    window.addEventListener('dragenter', (event) => {
      if (!can('upload') || !hasFileDrag(event)) return;
      event.preventDefault();
      dragDepth += 1;
      showDrop();
    });
    window.addEventListener('dragover', (event) => {
      if (!can('upload') || !hasFileDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) hideDrop();
    });
    window.addEventListener('drop', handleDrop);

    el.lb.addEventListener('click', (event) => {
      if (event.target.closest('[data-lb="close"]')) return closeLightbox();
      if (event.target.closest('[data-lb="edit"]')) {
        const entry = state.lb?.list[state.lb.index];
        if (entry) openEditor(entry);
        return;
      }
      if (event.target.closest('[data-lb="min"]')) return minimizeLightbox();
      if (event.target.closest('[data-lb="info"]')) return toggleInfo();
      if (event.target.closest('[data-lb="fs"]')) return toggleFullscreen();
      if (event.target.closest('.vp')) return;
      if (event.target.closest('[data-lb="prev"]')) return lbNav(-1);
      if (event.target.closest('[data-lb="next"]')) return lbNav(1);
      const restart = event.target.closest('[data-lb="restart"]');
      if (restart) {
        const player = state.lb?.player?.media;
        const entry = state.lb?.list[state.lb.index];
        if (player) { player.currentTime = 0; player.play?.().catch(() => {}); }
        if (entry) clearPosition(entry);
        restart.remove();
        return;
      }
      const orig = event.target.closest('[data-lb="orig"]');
      if (orig) {
        const img = $('.lb-img', el.lb);
        const entry = state.lb?.list[state.lb.index];
        if (img && entry) img.src = rawUrl(entry.path);
        orig.remove();
        return;
      }

      const action = event.target.closest('[data-act]');
      if (action && state.lb) return actOnLightbox(action.dataset.act, state.lb.list[state.lb.index]);

      if (event.target.classList.contains('lb-img')) {
        event.target.classList.toggle('zoomed');
        return;
      }
      if (event.target.classList.contains('lb-stage') || event.target.classList.contains('lb-media')) {
        closeLightbox();
      }
    });

    const topbar = $('.topbar');
    el.content.addEventListener('scroll', () => {
      state.scrollPositions.set(state.path, el.content.scrollTop);
      topbar.classList.toggle('scrolled', el.content.scrollTop > 4);
    }, { passive: true });
    let layoutRaf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(layoutRaf);
      layoutRaf = requestAnimationFrame(syncLayoutVars);
    });
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(syncLayoutVars);
      const statusbar = $('.statusbar');
      if (topbar) observer.observe(topbar);
      if (statusbar) observer.observe(statusbar);
    }
    window.addEventListener('resize', () => {
      if (state.mini?.kind === 'video') placeMiniVideo();
    });
    window.addEventListener('beforeunload', (event) => {
      if (!editorDirty()) return;
      event.preventDefault();
      event.returnValue = '';
    });
    bindMiniEvents();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    el.lb.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') pokeChrome();
      state.overChrome = Boolean(event.target.closest('.vp-controls, .lb-top, .lb-info'));
    });
    el.lb.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' || !event.target.closest('.vp-media')) pokeChrome();
    });

    let swipe = null;
    el.lb.addEventListener('touchstart', (event) => {
      const t = event.touches[0];
      const blocked = event.touches.length > 1 || event.target.closest('.vp-controls, .lb-top, .lb-info, .lb-text, .lb-img.zoomed');
      swipe = blocked ? null : { x: t.clientX, y: t.clientY, at: Date.now() };
    }, { passive: true });
    el.lb.addEventListener('touchend', (event) => {
      if (!swipe || !state.lb) return;
      const t = event.changedTouches[0];
      const dx = t.clientX - swipe.x;
      const dy = t.clientY - swipe.y;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 50 && Date.now() - swipe.at < 600) lbNav(dx < 0 ? 1 : -1);
      swipe = null;
    }, { passive: true });

    window.addEventListener('popstate', () => {
      if (state.ignorePop) { state.ignorePop = false; return; }
      overlays.pop();
      if (state.menu) closeMenu({ focus: false });
      if (state.closeModal) { state.closeModal(true); return; }
      if (state.editor) {
        if (editorDirty()) {
          state.editor.id = pushOverlayEntry();
          requestCloseEditor();
        } else {
          closeEditor({ force: true, fromPop: true });
        }
        return;
      }
      if (state.lb?.info) { toggleInfo({ fromPop: true }); return; }
      if (state.lb) { closeLightbox({ fromPop: true }); return; }
      if (state.detailsSheet) { closeDetails({ fromPop: true }); return; }
      if (history.state?.overlay) return;

      let path = location.pathname;
      try { path = decodeURIComponent(path); } catch { /* keep */ }
      load(path, { push: false });
    });

    const mq = matchMedia('(max-width: 760px)');
    mq.addEventListener('change', (event) => {
      if (event.matches) {
        el.details.classList.remove('open');
        if (state.detailsSheet) { el.details.hidden = false; el.sheetScrim.hidden = false; }
        else el.details.hidden = true;
        el.detailsBtn.classList.toggle('active', state.detailsSheet);
      } else {
        el.details.classList.remove('open');
        el.sheetScrim.hidden = true;
        document.body.classList.remove('sheet-open');
        document.body.style.overflow = state.lb ? 'hidden' : '';
        if (state.detailsSheet) {
          const id = state.detailsId;
          state.detailsSheet = false;
          state.detailsId = null;
          if (id) consumeOverlay(id);
        }
        el.details.hidden = !state.details;
        el.detailsBtn.classList.toggle('active', state.details);
        renderDetails();
      }
    });

    document.addEventListener('keydown', (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;

      if (event.key === 'Escape') {
        if (state.menu) { closeMenu({ focus: true }); return; }
        if (state.closeModal) { state.closeModal(); return; }
        if (state.editor) { requestCloseEditor(); return; }
        if (state.lb && (fullscreenElement() || Date.now() - (state.fsExitAt || 0) < 400)) return;
        if (state.lb && state.pseudoFs) { toggleFullscreen(); return; }
        if (state.lb?.info) { toggleInfo(); return; }
        if (state.lb) { closeLightbox(); return; }
        if (state.detailsSheet) { closeDetails(); return; }
        if (typing) { event.target.blur(); return; }
        if (state.selection.size) { state.touchSelect = false; clearSelection(); return; }
        if (state.results || state.q || state.kinds.size || state.modified) clearFilters();
        return;
      }

      if (state.closeModal || state.menu) return;

      if (state.lb) {
        pokeChrome();
        const player = state.lb.player;
        if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
          if (event.key === 'f') { event.preventDefault(); toggleFullscreen(); return; }
          if (event.key === 'i') { event.preventDefault(); toggleInfo(); return; }
          if (player) {
            if (event.key === 'ArrowLeft' && !event.shiftKey) { event.preventDefault(); player.seekBy(-10); return; }
            if (event.key === 'ArrowRight' && !event.shiftKey) { event.preventDefault(); player.seekBy(10); return; }
            if (event.key === 'ArrowUp') { event.preventDefault(); player.volumeBy(0.1); return; }
            if (event.key === 'ArrowDown') { event.preventDefault(); player.volumeBy(-0.1); return; }
            if (event.key === ' ' || event.key === 'k') { event.preventDefault(); player.toggle(); return; }
            if (event.key === 'j') { event.preventDefault(); player.seekBy(-10); return; }
            if (event.key === 'l') { event.preventDefault(); player.seekBy(10); return; }
            if (event.key === 'm') { event.preventDefault(); player.toggleMute(); return; }
            if (/^[0-9]$/.test(event.key)) { event.preventDefault(); player.seekTo(Number(event.key) / 10); return; }
          }
          if (event.key === 'N') { event.preventDefault(); lbNav(1); return; }
          if (event.key === 'P') { event.preventDefault(); lbNav(-1); return; }
        }
        if (player && !typing && (event.key === 'PageUp' || event.key === 'PageDown')) {
          event.preventDefault();
          lbNav(event.key === 'PageUp' ? -1 : 1);
          return;
        }
        if (event.key === 'ArrowLeft') { event.preventDefault(); lbNav(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); lbNav(1); }
        if (event.key === 'Enter') {
          event.preventDefault();
          if (state.lb.info) toggleInfo();
          else closeLightbox();
        }
        return;
      }

      if (typing) return;

      const miniFocused = Boolean(state.mini) && el.mini.contains(event.target);
      if (miniFocused && !state.editor && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          if (event.shiftKey) miniStep(event.key === 'ArrowLeft' ? -1 : 1);
          else miniSeekBy(event.key === 'ArrowLeft' ? -10 : 10);
          return;
        }
        if (event.key === ' ' || event.key === 'k') {
          event.preventDefault();
          toggleMiniPlay();
          return;
        }
        if (event.key === 'm') {
          event.preventDefault();
          toggleMiniMute();
          return;
        }
      }

      const onInteractive = event.target instanceof Element
        && event.target.closest('button, a, input, textarea, select, [contenteditable], [data-idx]');
      if (!typing && (event.key === 'PageDown' || event.key === 'PageUp')) {
        event.preventDefault();
        el.content.scrollBy({ top: (event.key === 'PageDown' ? 1 : -1) * el.content.clientHeight * 0.9, behavior: 'smooth' });
        return;
      }
      if (!typing && event.key === ' ' && !onInteractive) {
        event.preventDefault();
        el.content.scrollBy({ top: el.content.clientHeight * 0.9, behavior: 'smooth' });
        return;
      }
      if (!typing && !onInteractive && (event.key === 'Home' || event.key === 'End')) {
        event.preventDefault();
        el.content.scrollTo({ top: event.key === 'Home' ? 0 : el.content.scrollHeight, behavior: 'smooth' });
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        selectAll();
        return;
      }
      if (event.key === 'Delete' && state.selection.size && can('delete')) {
        event.preventDefault();
        openDeleteDialog(selectedEntries());
        return;
      }
      if (event.key === 'F2' && state.selection.size === 1 && can('rename')) {
        event.preventDefault();
        openRename(selectedEntries()[0]);
        return;
      }
      if (event.key === 'i') {
        event.preventDefault();
        toggleDetails();
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        el.q.focus();
        el.q.select();
      } else if (event.key === 'g') {
        setView('grid');
      } else if (event.key === 'l') {
        setView('list');
      } else if (event.key === 'r') {
        refresh();
      }
    });

    bindPowerButton();
  }

  function actOnLightbox(act, entry) {
    if (!entry) return;
    if (act === 'open') window.open(rawUrl(entry.path), '_blank', 'noopener');
    else if (act === 'download') download(entry);
    else if (act === 'copy') copyLink([entry]);
  }

  // ---------------------------------------------------------------- boot

  function boot() {
    const savedTheme = store.get('fs.theme');
    const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
    document.documentElement.dataset.theme = savedTheme || (prefersLight ? 'light' : 'dark');
    updateThemeIcon();

    $$('#viewSeg button').forEach((btn) => {
      const active = btn.dataset.view === state.view;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    el.details.hidden = !(state.details && !isPhone());

    if (el.brandMark) el.brandMark.dataset.original = el.brandMark.innerHTML;
    applyBrand();
    refreshDisk();
    syncLayoutVars();
    setupMediaSession();
    bind();

    let path = location.pathname;
    try { path = decodeURIComponent(path); } catch { /* keep encoded */ }
    load(path, { push: false });
  }

  boot();
})();
