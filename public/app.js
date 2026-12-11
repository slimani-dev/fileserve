/* fileserve UI — vanilla JS, no build step */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

  // ---------------------------------------------------------------- icons

  const svg = (path, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;

  const I = {
    chevron: svg('<path d="m9 6 6 6-6 6"/>'),
    chevronLeft: svg('<path d="m15 6-6 6 6 6"/>'),
    chevronRight: svg('<path d="m9 6 6 6-6 6"/>'),
    external: svg('<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18.5 14.5V19a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V7.5A1.5 1.5 0 0 1 5.5 6H10"/>'),
    download: svg('<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 19.5h16"/>'),
    link: svg('<path d="M10 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 1 0-5.7-5.7L11 6.8"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.6-1.6"/>'),
    x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    eye: svg('<path d="M2.8 12S6.6 5.8 12 5.8 21.2 12 21.2 12 17.4 18.2 12 18.2 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
    warning: svg('<path d="M12 3.8 21 19.8H3z"/><path d="M12 9.6v4.6"/><path d="M12 17.4h.01"/>'),
    folder: svg('<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M4.3 4.3l1.6 1.6M18.1 18.1l1.6 1.6M2.6 12h2.2M19.2 12h2.2M4.3 19.7l1.6-1.6M18.1 5.9l1.6-1.6"/>'),
    moon: svg('<path d="M20.4 14.6A8.4 8.4 0 0 1 9.4 3.6a8.4 8.4 0 1 0 11 11Z"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.3"/><path d="M12 7.7h.01"/>'),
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

  // ---------------------------------------------------------------- state

  const state = {
    path: '',
    data: null,
    results: null,
    error: null,
    loading: true,
    q: '',
    view: localStorage.getItem('fs.view') || 'grid',
    sort: localStorage.getItem('fs.sort') || 'name',
    desc: localStorage.getItem('fs.desc') === '1',
    list: [],
    shown: 0,
    kinds: new Set(), // type filter groups; empty = everything
    drawerOpen: false,
    loadingMore: false,
    loadCtl: null,
    lb: null,
    stopped: false,
    closeModal: null,
    ignorePop: false,
    token: $('meta[name="stop-token"]')?.content || '',
  };

  const el = {
    app: $('#app'),
    content: $('#content'),
    crumbs: $('#crumbs'),
    title: $('#title'),
    subtitle: $('#subtitle'),
    q: $('#q'),
    sort: $('#sort'),
    dirBtn: $('#dirBtn'),
    viewSeg: $('#viewSeg'),
    refreshBtn: $('#refreshBtn'),
    themeBtn: $('#themeBtn'),
    stopBtn: $('#stopBtn'),
    filterBtn: $('#filterBtn'),
    filterCount: $('#filterCount'),
    drawer: $('#drawer'),
    drawerBody: $('#drawerBody'),
    searchNotice: $('#searchNotice'),
    statusMain: $('#statusMain'),
    statusRight: $('#statusRight'),
    statusDot: $('#statusDot'),
    lb: $('#lightbox'),
    modal: $('#modal'),
    toasts: $('#toasts'),
    stopped: $('#stopped'),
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

  function quickMeta(entry) {
    return '';
  }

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
    // nothing worth resuming, or (nearly) finished: forget it
    if (!duration || time < 5 || time > duration - 8 || time / duration > 0.97) delete all[key];
    else all[key] = { t: Math.floor(time), d: Math.floor(duration), at: Date.now() };
    const keys = Object.keys(all);
    if (keys.length > POS_MAX) {
      keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - POS_MAX).forEach((k) => delete all[k]);
    }
    try { localStorage.setItem(POS_KEY, JSON.stringify(all)); } catch { /* storage full or blocked */ }
  }

  function clearPosition(entry) {
    const all = readPositions();
    delete all[posKey(entry)];
    try { localStorage.setItem(POS_KEY, JSON.stringify(all)); } catch { /* ignore */ }
  }

  // Wire a <video>/<audio> in the viewer: resume, then keep saving.
  function trackPlayback(media, entry) {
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
      const tools = $('.lb-tools', el.lb);
      if (tools) {
        tools.insertAdjacentHTML('afterbegin', `<button class="act lb-orig" data-lb="restart" title="Play from the beginning">Resumed at ${fmtDuration(saved.t)} · Start over</button>`);
      }
    }
    media.addEventListener('timeupdate', () => {
      const now = Date.now();
      if (now - last > 2000) { last = now; save(); }
    });
    media.addEventListener('pause', save);
    media.addEventListener('seeked', save);
    media.addEventListener('ended', () => clearPosition(entry));
    state.lb.saveMedia = save;
  }

  // ---------------------------------------------------------------- meta

  const metaCache = new Map();

  function loadMeta(entry) {
    const key = `${entry.path}|${entry.mtime}`;
    if (metaCache.has(key)) return metaCache.get(key);
    const promise = fetch(`/_api/meta?path=${encodeURIComponent(entry.path)}`)
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}));
    metaCache.set(key, promise);
    return promise;
  }

  const metaObserver = new IntersectionObserver((entries) => {
    for (const item of entries) {
      if (!item.isIntersecting) continue;
      const card = item.target;
      metaObserver.unobserve(card);
      const entry = state.list[Number(card.dataset.idx)];
      const badge = card.querySelector('.meta-badge');
      if (!entry || !badge) continue;
      loadMeta(entry).then((meta) => {
        const label = metaLabel(entry.kind, meta);
        if (label) badge.textContent = label;
      });
    }
  }, { rootMargin: '250px' });

  function watchMeta() {
    for (const card of $$('[data-meta-path]:not([data-watched])', el.content)) {
      card.dataset.watched = '1';
      metaObserver.observe(card);
    }
  }

  // ---------------------------------------------------------------- render

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function sortEntries(list) {
    const dir = state.desc ? -1 : 1;
    return list.sort((a, b) => {
      if (a.dir !== b.dir) return a.dir ? -1 : 1;
      let res = 0;
      if (state.sort === 'name') res = collator.compare(a.name, b.name);
      else if (state.sort === 'date') res = (a.mtime || 0) - (b.mtime || 0);
      else if (state.sort === 'size') res = (a.size || 0) - (b.size || 0);
      else if (state.sort === 'type') res = collator.compare(a.kind, b.kind) || collator.compare(a.name, b.name);
      return res * dir;
    });
  }

  const KIND_GROUPS = [
    ['dir', 'Folders'], ['image', 'Images'], ['video', 'Videos'], ['audio', 'Audio'],
    ['pdf', 'PDFs'], ['docs', 'Documents'], ['text', 'Text & code'], ['archive', 'Archives'], ['other', 'Other'],
  ];
  const groupOf = (entry) => {
    if (entry.dir) return 'dir';
    const k = entry.kind;
    if (k === 'doc' || k === 'sheet' || k === 'slides') return 'docs';
    if (k === 'code' || k === 'text') return 'text';
    if (['image', 'video', 'audio', 'pdf', 'archive'].includes(k)) return k;
    return 'other';
  };
  const byKind = (list) => (state.kinds.size ? list.filter((e) => state.kinds.has(groupOf(e))) : list);

  function currentList() {
    if (state.results) return sortEntries(byKind(state.results.entries.slice()));
    const entries = (state.data?.entries || []).slice();
    const q = state.q.trim().toLowerCase();
    const filtered = q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries;
    return sortEntries(byKind(filtered));
  }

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

  function updateChrome() {
    const data = state.data;
    const rootName = data?.root?.name || 'files';
    const crumbs = data?.crumbs || crumbsFor(state.path);
    if (crumbs[0]) crumbs[0] = { ...crumbs[0], name: rootName };

    el.crumbs.innerHTML = crumbs.map((crumb, index) => {
      const last = index === crumbs.length - 1;
      const sep = index ? `<span class="crumb-sep">${I.chevron}</span>` : '';
      if (last) {
        return `${sep}<span class="crumb current" title="${esc(crumb.name)}">${esc(crumb.name)}</span>`;
      }
      return `${sep}<a class="crumb" href="${dirUrl(crumb.path)}" data-crumb="${esc(crumb.path)}" title="${esc(crumb.name)}">${esc(crumb.name)}</a>`;
    }).join('');
    el.crumbs.scrollLeft = el.crumbs.scrollWidth;

    const pageName = state.path ? state.path.split('/').pop() : rootName;
    el.title.textContent = state.loading && !data ? 'Loading…' : pageName;
    document.title = `${pageName} · fileserve`;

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
      if (state.q.trim()) sub += ` · ${state.list.length} matching “${state.q.trim()}”`;
      else if (state.kinds.size) sub += ` · ${state.list.length} shown`;
    }
    el.subtitle.textContent = sub;

    $$('#viewSeg button').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === state.view));
    el.sort.value = state.sort;
    el.dirBtn.classList.toggle('desc', state.desc);
    el.dirBtn.title = state.desc ? 'Descending — click for ascending' : 'Ascending — click for descending';

    el.filterCount.hidden = !state.kinds.size;
    el.filterCount.textContent = String(state.kinds.size);
    el.filterBtn.classList.toggle('active', state.kinds.size > 0);
    if (state.drawerOpen) drawDrawer();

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
      const html = `${upd}<span class="engine">thumbs: ${esc(f.engine)} · fileserve v${esc(f.version)}</span>${repo}`;
      if (el.statusRight.innerHTML !== html) el.statusRight.innerHTML = html;
    }
  }

  function loadedSize() {
    return (state.data?.entries || []).reduce((sum, e) => sum + (e.dir ? 0 : e.size || 0), 0);
  }

  function skeletonView() {
    const cards = Array.from({ length: 8 }, () => (
      '<div class="sk-card"><div class="sk-thumb"></div><div class="sk-body"><div class="sk-line"></div><div class="sk-line short"></div></div></div>'
    )).join('');
    return `<div class="skeleton">${cards}</div>`;
  }

  function emptyBlock(icon, title, text, withClear) {
    return `<div class="empty">
      <div class="empty-ic">${icon}</div>
      <h2>${title}</h2>
      <p>${text}</p>
      ${withClear ? '<button class="btn ghost" data-clear>Clear search</button>' : ''}
    </div>`;
  }

  function errorView() {
    return `<div class="error">
      <div class="error-ic">${I.warning}</div>
      <h2>Could not open this folder</h2>
      <p>${esc(state.error)}</p>
      <button class="btn" data-retry>Try again</button>
    </div>`;
  }

  function actions(entry) {
    if (entry.dir) return '';
    const primary = entry.view
      ? `<button class="act" data-act="preview" title="Preview">${I.eye}</button>`
      : `<button class="act" data-act="open" title="Open in new tab">${I.external}</button>`;
    return `${primary}<button class="act" data-act="download" title="Download">${I.download}</button><button class="act" data-act="copy" title="Copy link">${I.link}</button>`;
  }

  function card(entry, index) {
    const kind = entry.dir ? 'dir' : entry.kind;
    const hasThumb = entry.thumb && !entry.dir;
    const href = entry.dir ? dirUrl(entry.path) : rawUrl(entry.path);
    const metaAttrs = !entry.dir && state.sort !== 'name' ? '' : '';
    const metaTag = entry.dir
      ? `<span class="folder-count">${entry.items == null ? 'folder' : `${entry.items} item${entry.items === 1 ? '' : 's'}`}</span>`
      : `<span class="meta-badge"></span>`;

    return `<a class="card k-${kind}" href="${href}" data-idx="${index}"
        ${entry.dir ? '' : `data-meta-path="${esc(entry.path)}" data-meta-kind="${entry.kind}"`}
        ${metaAttrs}>
      <div class="thumb ${entry.dir ? 'folder' : ''} ${hasThumb ? 'has-thumb' : ''} ${entry.kind === 'pdf' ? 'doc' : ''}">
        <div class="glyph">${glyph(kind)}</div>
        ${hasThumb && entry.kind === 'pdf' ? `<img class="thumbimg blur" loading="lazy" decoding="async" src="${thumbUrl(entry)}" alt="" aria-hidden="true">` : ''}
        ${hasThumb ? `<img class="thumbimg ${entry.kind === 'pdf' ? 'doc' : ''} ${isSvg(entry) ? 'vector' : ''}" loading="lazy" decoding="async" src="${thumbUrl(entry)}" alt="">` : ''}
        ${hasThumb ? '' : `<img class="sys" src="/_api/icon?kind=${kind}" alt="" onerror="this.remove()">`}
        <span class="kind-badge">${esc(badgeLabel(entry))}</span>
        ${metaTag}
        ${watchBar(entry)}
        <div class="actions">${actions(entry)}</div>
      </div>
      <div class="cname" title="${esc(entry.name)}">${esc(entry.name)}</div>
      <div class="cmeta">
        ${state.results ? `<a class="reveal" href="${dirUrl(entry.parent)}" data-reveal="${esc(entry.parent)}" title="/${esc(entry.parent)}">/${esc(entry.parent || '')}</a>` : ''}
        ${entry.dir
          ? (entry.items == null ? '' : `<span class="size">${entry.items} item${entry.items === 1 ? '' : 's'}</span><span class="sep">·</span>`)
          : `<span class="size">${fmtSize(entry.size)}</span><span class="sep">·</span>`}
        <span title="${esc(fmtDateFull(entry.mtime))}">${fmtDate(entry.mtime)}</span>
      </div>
    </a>`;
  }

  function watchBar(entry) {
    if (entry.dir || (entry.kind !== 'video' && entry.kind !== 'audio')) return '';
    const pos = getPosition(entry);
    if (!pos || !pos.d) return '';
    const pct = Math.min(100, Math.max(2, (pos.t / pos.d) * 100));
    return `<span class="watch-bar" title="Stopped at ${fmtDuration(pos.t)}"><span style="width:${pct.toFixed(1)}%"></span></span>`;
  }

  function refreshWatchBars(entries) {
    const paths = new Set(entries.map((e) => e.path));
    for (const cardEl of $$('.card[data-idx]', el.content)) {
      const entry = state.list[Number(cardEl.dataset.idx)];
      if (!entry || !paths.has(entry.path)) continue;
      cardEl.querySelector('.watch-bar')?.remove();
      cardEl.querySelector('.thumb')?.insertAdjacentHTML('beforeend', watchBar(entry));
    }
  }

  function row(entry, index) {
    const kind = entry.dir ? 'dir' : entry.kind;
    const hasThumb = entry.thumb && !entry.dir;
    const href = entry.dir ? dirUrl(entry.path) : rawUrl(entry.path);
    return `<a class="row" href="${href}" data-idx="${index}" data-meta-path="${esc(entry.path)}">
      <span class="row-ic k-${kind} ${hasThumb ? 'has-thumb' : ''}">${glyph(kind)}${hasThumb
        ? `<img class="thumbimg" loading="lazy" decoding="async" src="${thumbUrl(entry)}" alt="">`
        : `<img class="sys" src="/_api/icon?kind=${kind}" alt="" onerror="this.remove()">`}</span>
      <span class="rname"><span>${esc(entry.name)}</span></span>
      <span class="rkind">${esc(entry.dir ? 'Folder' : (entry.ext || entry.kind))}</span>
      <span class="rsize">${entry.dir ? '—' : fmtSize(entry.size)}</span>
      <span class="rdate" title="${esc(fmtDateFull(entry.mtime))}">${fmtDate(entry.mtime)}</span>
      <span class="racts">${actions(entry)}</span>
    </a>`;
  }

  function bodyView() {
    if (!state.list.length) {
      if (state.results) return emptyBlock(I.warning, 'No matches anywhere', `Nothing under this folder matched “${esc(state.results.query)}”.`, true);
      if (state.kinds.size && !state.q.trim()) return emptyBlock(I.warning, 'Nothing of that type here', 'No files in this folder match the type filter.', true);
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

  // Append the next chunk of cards/rows when the bottom sentinel comes into view.
  const moreObserver = new IntersectionObserver((items) => {
    if (items.some((item) => item.isIntersecting)) showMore();
  }, { rootMargin: '800px' });

  function showMore() {
    const box = $('#items', el.content);
    if (!box || state.shown >= state.list.length) return;
    const from = state.shown;
    state.shown = Math.min(state.list.length, state.shown + CHUNK);
    box.insertAdjacentHTML('beforeend', itemsHtml(from, state.shown));
    const more = $('#more', el.content);
    if (more) more.textContent = moreLabel();
    watchMeta();
    requestAnimationFrame(nudgeMore);
  }

  // The observer only fires on changes; if the sentinel is still on screen
  // (short chunk, or new entries arrived while sitting at the bottom) keep going.
  function nudgeMore() {
    const more = $('#more', el.content);
    if (more && state.shown < state.list.length && more.getBoundingClientRect().top < innerHeight + 800) showMore();
  }

  function render(opts = {}) {
    moreObserver.disconnect();
    updateChrome();
    if (state.stopped) return;

    if (state.loading) {
      state.list = [];
      el.content.innerHTML = skeletonView();
      return;
    }
    if (state.error) {
      state.list = [];
      el.content.innerHTML = errorView();
      return;
    }

    const keep = opts.keepShown ? state.shown : 0;
    state.list = currentList();
    state.shown = Math.min(state.list.length, Math.max(CHUNK, keep));
    el.content.innerHTML = state.error ? errorView() : bodyView();
    updateChrome();
    watchMeta();
    const more = $('#more', el.content);
    if (more) moreObserver.observe(more);
  }

  // ---------------------------------------------------------------- data loads

  async function load(rel, { push = true } = {}) {
    const clean = String(rel || '').replace(/^\/+|\/+$/g, '');
    state.path = clean;
    state.results = null;
    state.q = '';
    state.data = state.data && push ? state.data : state.data;
    el.q.value = '';
    state.loading = true;
    state.error = null;
    render();

    state.loadCtl?.abort();
    const ctl = new AbortController();
    state.loadCtl = ctl;
    state.loadingMore = false;

    try {
      state.data = await fetchPage(clean, 0, PAGE_FIRST, ctl.signal);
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

    if (push) {
      const url = dirUrl(clean);
      if (url !== location.pathname) history.pushState({ path: clean }, '', url);
    }
  }

  async function fetchPage(path, offset, limit, signal) {
    const params = new URLSearchParams({ path, offset: String(offset), limit: String(limit) });
    const res = await fetch(`/_api/list?${params}`, { signal });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    return res.json();
  }

  // Fetch the remaining pages of a big folder in the background. With the
  // default name order the new entries land after what is on screen, so they
  // only extend the list; any other order re-renders once, when all are in.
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

  const appendOnly = () => state.sort === 'name' && !state.desc && !state.q.trim() && !state.results;

  async function deepSearch() {
    const q = el.q.value.trim();
    if (q.length < 2) {
      toast('Type at least 2 characters to search everywhere', 'warn');
      return;
    }
    state.searching = true;
    el.searchNotice.hidden = false;
    el.searchNotice.innerHTML = '<span>Searching subfolders…</span>';

    try {
      const res = await fetch(`/_api/search?q=${encodeURIComponent(q)}&path=${encodeURIComponent(state.path)}`);
      if (!res.ok) throw new Error('Search failed');
      state.results = await res.json();
      state.q = q;
      state.searching = false;
      render();
    } catch (err) {
      state.searching = false;
      toast(err.message, 'err');
      renderNotice();
    }
  }

  function clearSearch() {
    state.kinds.clear();
    state.q = '';
    state.results = null;
    el.q.value = '';
    render();
  }

  function openEntry(entry) {
    if (entry.dir) {
      load(entry.path);
      return;
    }
    if (entry.view) {
      openLightbox(entry);
      return;
    }
    window.open(rawUrl(entry.path), '_blank', 'noopener');
  }

  // ---------------------------------------------------------------- player
  // Our own video/audio controls in the style of Google Drive's player: a slim
  // progress bar with a vertical handle and controls grouped in translucent pills.

  const fill = (path) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${path}</svg>`;
  const P = {
    play: fill('<path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.2-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z"/>'),
    pause: fill('<rect x="6" y="5" width="4" height="14" rx="1.3"/><rect x="14" y="5" width="4" height="14" rx="1.3"/>'),
    replay: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v3.7h3.7"/><path d="m10.5 9.2 4 2.8-4 2.8z" fill="currentColor"/>', 'stroke-width="1.9"'),
    back10: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 3.5v3.7h3.7"/><text x="12.3" y="15.1" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor" stroke="none" font-family="Roboto,Arial,sans-serif">10</text>', 'stroke-width="1.9"'),
    fwd10: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 3.5v3.7h-3.7"/><text x="11.7" y="15.1" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor" stroke="none" font-family="Roboto,Arial,sans-serif">10</text>', 'stroke-width="1.9"'),
    volume: svg('<path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z" fill="currentColor"/><path d="M15 9a4 4 0 0 1 0 6"/><path d="M17.6 6.4a7.6 7.6 0 0 1 0 11.2"/>', 'stroke-width="1.9"'),
    muted: svg('<path d="M4 9.5h3.2L11.5 6v12l-4.3-3.5H4z" fill="currentColor"/><path d="m15.5 9.5 5 5M20.5 9.5l-5 5"/>', 'stroke-width="1.9"'),
    fullscreen: svg('<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>', 'stroke-width="2"'),
    exitFullscreen: svg('<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20"/>', 'stroke-width="2"'),
    pip: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" fill="currentColor" stroke="none"/>'),
    next: fill('<path d="M6 6.4v11.2a.9.9 0 0 0 1.4.75l8-5.6a.9.9 0 0 0 0-1.5l-8-5.6A.9.9 0 0 0 6 6.4Z"/><rect x="16.5" y="6" width="2.3" height="12" rx="1.1"/>'),
    prev: fill('<path d="M18 6.4v11.2a.9.9 0 0 1-1.4.75l-8-5.6a.9.9 0 0 1 0-1.5l8-5.6a.9.9 0 0 1 1.4.75Z"/><rect x="5.2" y="6" width="2.3" height="12" rx="1.1"/>'),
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

  function playerHtml(entry, { hasPrev, hasNext }) {
    const audio = entry.kind === 'audio';
    const tag = audio ? 'audio' : 'video';
    const poster = !audio && entry.thumb ? `poster="${thumbUrl(entry)}"` : '';
    const pip = !audio && document.pictureInPictureEnabled
      ? `<button class="vp-btn vp-pip" data-vp="pip" title="Picture in picture" aria-label="Picture in picture">${P.pip}</button>` : '';
    const fs = audio ? '' : `<button class="vp-btn" data-vp="fs" title="Full screen (f)" aria-label="Full screen">${isFullscreen() ? P.exitFullscreen : P.fullscreen}</button>`;
    return `<div class="vp ${audio ? 'audio' : 'video'} paused">
      ${audio ? `<img class="wave" src="${thumbUrl(entry)}" alt="">` : ''}
      <${tag} class="vp-media" src="${rawUrl(entry.path)}" ${poster} preload="metadata" autoplay playsinline></${tag}>
      <div class="vp-spinner"></div>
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
            <button class="vp-btn" data-vp="back" title="Back 10 seconds (j)" aria-label="Back 10 seconds">${P.back10}</button>
            <button class="vp-btn" data-vp="fwd" title="Forward 10 seconds (l)" aria-label="Forward 10 seconds">${P.fwd10}</button>
            <span class="vp-time">0:00 / 0:00</span>
          </div>
          <div class="vp-group vp-hide-sm">
            <button class="vp-btn" data-vp="prev" title="Previous file" aria-label="Previous file" ${hasPrev ? '' : 'disabled'}>${P.prev}</button>
            <button class="vp-btn" data-vp="next" title="Next file" aria-label="Next file" ${hasNext ? '' : 'disabled'}>${P.next}</button>
          </div>
          <div class="vp-spacer"></div>
          <div class="vp-group">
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
    let dragging = false;

    const savedVolume = Number(localStorage.getItem('fs.volume'));
    if (Number.isFinite(savedVolume) && localStorage.getItem('fs.volume') !== null) media.volume = savedVolume;
    media.muted = localStorage.getItem('fs.muted') === '1';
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
      big.innerHTML = media.ended ? P.replay : P.play;
      big.classList.toggle('replay', media.ended);
      pokeChrome();
    };
    const syncVolume = () => {
      const silent = media.muted || media.volume === 0;
      muteBtn.innerHTML = silent ? P.muted : P.volume;
      volume.value = String(media.muted ? 0 : media.volume);
      try {
        localStorage.setItem('fs.volume', String(media.volume));
        localStorage.setItem('fs.muted', media.muted ? '1' : '0');
      } catch { /* ignore */ }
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
    };

    function flashSeek(delta) {
      const side = $(`.vp-seek.${delta < 0 ? 'left' : 'right'}`, root);
      if (!side) return;
      side.classList.add('show');
      clearTimeout(side.timer);
      side.timer = setTimeout(() => side.classList.remove('show'), 450);
    }

    // progress: click or drag to seek, hover shows the time under the pointer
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

    root.addEventListener('click', (event) => {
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
      else if (act === 'pip') {
        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        else media.requestPictureInPicture?.().catch(() => {});
      } else if (act === 'fs') toggleFullscreen();
      else if (act === 'prev') lbNav(-1);
      else if (act === 'next') lbNav(1);
    });

    // the picture itself: a mouse click plays/pauses and a double click goes full screen;
    // on touch a tap shows or hides the controls and a double tap on a side skips 10 seconds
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

  // ---------------------------------------------------------------- full screen & idle chrome
  // The whole viewer goes full screen (not the <video>), so moving to the next
  // file keeps it full screen whatever its type.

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
      // iPhone Safari has no element full screen: hide the viewer chrome instead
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

  // ---------------------------------------------------------------- lightbox

  function openLightbox(entry) {
    const list = state.list.filter((item) => !item.dir && item.view);
    const index = list.findIndex((item) => item.path === entry.path);
    if (index < 0) return;
    state.lb = { list, index, info: false };
    renderLightbox();
    el.lb.hidden = false;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('lb-open');
    pushOverlayEntry();
  }

  function closeLightbox() {
    if (!state.lb) return;
    state.lb.saveMedia?.();
    releaseMedia();
    const played = state.lb.list.filter((e) => e.kind === 'video' || e.kind === 'audio');
    state.lb = null;
    clearTimeout(state.idleTimer);
    state.pseudoFs = false;
    if (fullscreenElement()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    el.lb.classList.remove('lb-fs', 'idle');
    refreshWatchBars(played);
    el.lb.hidden = true;
    el.lb.innerHTML = '';
    document.body.classList.remove('lb-open');
    el.lb.classList.remove('info-open');
    document.body.style.overflow = state.closeModal ? 'hidden' : '';
    consumeOverlayEntry();
  }

  // The details panel gets its own history entry, so Back (or the return
  // gesture on a phone) closes the panel first, then the viewer.
  function toggleInfo({ fromPop = false } = {}) {
    if (!state.lb) return;
    state.lb.info = !state.lb.info;
    if (state.lb.info) {
      history.pushState({ ...(history.state || {}), overlay: true, panel: true }, '', location.href);
    } else if (!fromPop && history.state?.panel) {
      state.ignorePop = true;
      history.back();
    }
    el.lb.classList.toggle('info-open', state.lb.info);
    const button = el.lb.querySelector('[data-lb="info"]');
    if (button) {
      button.classList.toggle('active', state.lb.info);
      button.setAttribute('aria-pressed', String(state.lb.info));
    }
  }

  // a detached <video> keeps playing its sound and downloading: stop it for real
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
    let media = '';

    let origBtn = '';
    if (kind === 'image') {
      // Big originals open as a 2048px preview; the button swaps in the real file.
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
      // preload=metadata + Range requests: the browser streams, it never pulls the whole file
      media = playerHtml(entry, { hasPrev: index > 0, hasNext: index < list.length - 1 });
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
            ${origBtn}
            <button class="act" data-lb="fs" title="${isFullscreen() ? 'Exit full screen' : 'Full screen'} (f)" aria-label="Full screen">${isFullscreen() ? P.exitFullscreen : P.fullscreen}</button>
            <button class="act ${state.lb.info ? 'active' : ''}" data-lb="info" title="Details (i)" aria-label="Toggle details" aria-pressed="${state.lb.info ? 'true' : 'false'}">${I.info}</button>
            <button class="act" data-act="download" title="Download">${I.download}</button>
            <button class="act" data-act="open" title="Open in new tab">${I.external}</button>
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

    fillInfo(entry);

    const playerRoot = $('.vp', el.lb);
    state.lb.player = playerRoot ? mountPlayer(playerRoot) : null;
    if (state.lb.player) trackPlayback(state.lb.player.media, entry);
    pokeChrome();

    if ((kind === 'text' || kind === 'code') && !isHtml(entry)) {
      const pre = el.lb.querySelector('.lb-text');
      fetch(`/_api/text?path=${encodeURIComponent(entry.path)}`)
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

  function fillInfo(entry) {
    const box = $('#lbInfo', el.lb);
    if (!box) return;
    const rows = [
      ['Type', entry.mime || entry.kind],
      ['Size', fmtSize(entry.size)],
      ['Modified', fmtDateFull(entry.mtime)],
      ['Path', `/${entry.path}`],
    ];
    box.innerHTML = rows.map(([key, value]) => (
      `<div class="info-row"><span class="info-k">${esc(key)}</span><span class="info-v">${esc(value)}</span></div>`
    )).join('');

    loadMeta(entry).then((meta) => {
      if (!state.lb || state.lb.list[state.lb.index]?.path !== entry.path) return;
      for (const [key, value] of metaRows(entry.kind, meta)) {
        const node = document.createElement('div');
        node.className = 'info-row';
        node.innerHTML = `<span class="info-k">${esc(key)}</span><span class="info-v">${esc(value)}</span>`;
        box.appendChild(node);
      }
    });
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

  // ---------------------------------------------------------------- actions

  async function copyLink(entry) {
    const url = location.origin + rawUrl(entry.path);
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied to clipboard', 'ok');
    } catch {
      window.prompt('Copy this link', url);
    }
  }

  function download(entry) {
    const a = document.createElement('a');
    a.href = `${rawUrl(entry.path)}?download=1`;
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function actOn(act, entry) {
    if (!entry) return;
    if (act === 'preview') openEntry(entry);
    else if (act === 'open') window.open(rawUrl(entry.path), '_blank', 'noopener');
    else if (act === 'download') download(entry);
    else if (act === 'copy') copyLink(entry);
  }

  // ---------------------------------------------------------------- modal

  function pushOverlayEntry() {
    if (history.state?.overlay) return;
    history.pushState({ ...(history.state || {}), overlay: true }, '', location.href);
  }

  function consumeOverlayEntry() {
    if (!history.state?.overlay) return;
    state.ignorePop = true;
    // a details-panel entry sits on top of the viewer's: drop both
    history.go(history.state.panel ? -2 : -1);
  }

  function openModal({ title, body, confirm = 'Confirm', cancel = 'Cancel', danger = false, input = null, onConfirm }) {
    el.modal.hidden = false;
    el.modal.innerHTML = `
      <div class="modal-card" role="document">
        <h2 class="modal-title">${title}</h2>
        <p class="modal-body">${body}</p>
        ${input ? `<div class="field"><input id="modalInput" type="text" placeholder="${esc(input.placeholder || '')}" value="${esc(input.value || '')}" autocomplete="off" spellcheck="false"></div>` : ''}
        <div class="modal-error" id="modalError" hidden></div>
        <div class="modal-actions">
          <button class="btn ghost" data-modal="cancel">${cancel}</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" data-modal="ok">${confirm}</button>
        </div>
      </div>`;
    document.body.style.overflow = 'hidden';
    pushOverlayEntry();

    const close = () => {
      el.modal.hidden = true;
      el.modal.innerHTML = '';
      document.body.style.overflow = state.lb ? 'hidden' : '';
      state.closeModal = null;
      consumeOverlayEntry();
    };
    state.closeModal = close;

    const inputEl = $('#modalInput', el.modal);
    if (inputEl) {
      inputEl.focus();
      inputEl.select();
    } else {
      $('[data-modal="ok"]', el.modal).focus();
    }

    const errorEl = $('#modalError', el.modal);
    const submit = async () => {
      const value = inputEl ? inputEl.value.trim() : true;
      if (inputEl && !value) return;
      const button = $('[data-modal="ok"]', el.modal);
      button.disabled = true;
      try {
        const result = await onConfirm(value);
        if (result !== false) close();
      } catch (err) {
        errorEl.hidden = false;
        errorEl.textContent = err.message || 'Something went wrong';
        button.disabled = false;
      }
    };

    $('[data-modal="ok"]', el.modal).addEventListener('click', submit);
    $('[data-modal="cancel"]', el.modal).addEventListener('click', close);
    el.modal.addEventListener('click', (event) => {
      if (event.target === el.modal) close();
    });
    el.modal.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && inputEl) {
        event.preventDefault();
        submit();
      }
    });
  }

  function stopServer() {
    openModal({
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
        return true;
      },
    });
  }

  // ---------------------------------------------------------------- filter drawer

  function drawDrawer() {
    const counts = new Map();
    for (const e of (state.results ? state.results.entries : state.data?.entries || [])) {
      const g = groupOf(e);
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    const sorts = [['name', 'Name'], ['date', 'Modified'], ['size', 'Size'], ['type', 'Type']];
    el.drawerBody.innerHTML = `
      <section>
        <h3>Sort by</h3>
        <div class="opt-list">${sorts.map(([v, label]) => `<button class="opt ${state.sort === v ? 'on' : ''}" data-sort="${v}">${label}</button>`).join('')}</div>
      </section>
      <section>
        <h3>Order</h3>
        <div class="opt-list two">
          <button class="opt ${state.desc ? '' : 'on'}" data-desc="0">Ascending</button>
          <button class="opt ${state.desc ? 'on' : ''}" data-desc="1">Descending</button>
        </div>
      </section>
      <section>
        <h3>View</h3>
        <div class="opt-list two">
          <button class="opt ${state.view === 'grid' ? 'on' : ''}" data-view="grid">Grid</button>
          <button class="opt ${state.view === 'list' ? 'on' : ''}" data-view="list">List</button>
        </div>
      </section>
      <section>
        <h3>Show</h3>
        <div class="chips">${KIND_GROUPS.filter(([g]) => counts.get(g) || state.kinds.has(g)).map(([g, label]) => `
          <button class="chip ${state.kinds.has(g) ? 'on' : ''}" data-kind="${g}" aria-pressed="${state.kinds.has(g)}">${esc(label)}<span>${counts.get(g) || 0}</span></button>`).join('')}
        </div>
        ${state.loadingMore ? '<p class="drawer-note">Counts grow as the folder finishes loading.</p>' : ''}
      </section>`;
  }

  function openDrawer() {
    state.drawerOpen = true;
    drawDrawer();
    el.drawer.hidden = false;
    el.filterBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    pushOverlayEntry();
  }

  function closeDrawer({ fromPop = false } = {}) {
    if (!state.drawerOpen) return;
    state.drawerOpen = false;
    el.drawer.hidden = true;
    el.filterBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    if (!fromPop) consumeOverlayEntry();
  }

  function bindDrawer() {
    el.filterBtn.addEventListener('click', openDrawer);
    el.drawer.addEventListener('click', (event) => {
      if (event.target === el.drawer || event.target.closest('[data-drawer="close"]')) return closeDrawer();
      if (event.target.closest('[data-drawer="reset"]')) {
        state.kinds.clear();
        state.sort = 'name';
        state.desc = false;
        localStorage.setItem('fs.sort', state.sort);
        localStorage.setItem('fs.desc', '0');
        return render();
      }
      const t = event.target.closest('[data-sort],[data-desc],[data-view],[data-kind]');
      if (!t) return;
      if (t.dataset.sort) { state.sort = t.dataset.sort; localStorage.setItem('fs.sort', state.sort); }
      if (t.dataset.desc) { state.desc = t.dataset.desc === '1'; localStorage.setItem('fs.desc', state.desc ? '1' : '0'); }
      if (t.dataset.view) { setView(t.dataset.view); return; }
      if (t.dataset.kind) {
        const g = t.dataset.kind;
        if (state.kinds.has(g)) state.kinds.delete(g); else state.kinds.add(g);
      }
      render();
    });
  }

  // Long-press on the power button: delete everything inside the served folder.
  function wipeFolder() {
    const name = state.data?.root?.name || '';
    if (!name) return;
    openModal({
      title: 'Delete everything in this folder?',
      body: `Every file and subfolder inside <code>${esc(name)}</code> will be deleted permanently, hidden files included. The folder itself stays. <strong>This cannot be undone.</strong><br><br>Type <code>${esc(name)}</code> to confirm.`,
      confirm: 'Delete everything',
      cancel: 'Cancel',
      danger: true,
      input: { placeholder: name },
      onConfirm: async (value) => {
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
        load('', { push: true });
        return true;
      },
    });
  }

  // Click = stop dialog; hold for 800 ms = delete dialog.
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
      if (event.button !== 0) return;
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
    localStorage.setItem('fs.view', state.view);
    render();
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('fs.theme', next);
    updateThemeIcon();
  }

  function updateThemeIcon() {
    const theme = document.documentElement.dataset.theme;
    el.themeBtn.innerHTML = theme === 'dark' ? I.moon : I.sun;
    el.themeBtn.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  }

  function refresh() {
    el.refreshBtn.classList.add('spinning');
    setTimeout(() => el.refreshBtn.classList.remove('spinning'), 650);
    load(state.path, { push: false });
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
      const clear = event.target.closest('[data-clear]');
      if (clear) { event.preventDefault(); clearSearch(); return; }

      const retry = event.target.closest('[data-retry]');
      if (retry) { event.preventDefault(); load(state.path, { push: false }); return; }

      const reveal = event.target.closest('[data-reveal]');
      if (reveal) {
        event.preventDefault();
        event.stopPropagation();
        load(reveal.dataset.reveal);
        return;
      }

      const action = event.target.closest('[data-act]');
      const target = event.target.closest('[data-idx]');
      if (!target) return;
      const entry = state.list[Number(target.dataset.idx)];
      if (!entry) return;

      if (action) {
        event.preventDefault();
        event.stopPropagation();
        actOn(action.dataset.act, entry);
        return;
      }

      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      openEntry(entry);
    });

    el.crumbs.addEventListener('click', (event) => {
      const link = event.target.closest('a[data-crumb]');
      if (!link) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      load(link.dataset.crumb);
    });

    el.searchNotice.addEventListener('click', (event) => {
      if (event.target.closest('[data-clear]')) clearSearch();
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

    el.sort.addEventListener('change', () => {
      state.sort = el.sort.value;
      localStorage.setItem('fs.sort', state.sort);
      render();
    });

    el.dirBtn.addEventListener('click', () => {
      state.desc = !state.desc;
      localStorage.setItem('fs.desc', state.desc ? '1' : '0');
      render();
    });

    el.viewSeg.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (button) setView(button.dataset.view);
    });

    el.themeBtn.addEventListener('click', toggleTheme);
    el.refreshBtn.addEventListener('click', refresh);
    bindPowerButton();
    bindDrawer();

    el.lb.addEventListener('click', (event) => {
      if (event.target.closest('[data-lb="close"]')) return closeLightbox();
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
      if (action && state.lb) return actOn(action.dataset.act, state.lb.list[state.lb.index]);

      if (event.target.classList.contains('lb-img')) {
        event.target.classList.toggle('zoomed');
        return;
      }
      if (event.target.classList.contains('lb-stage') || event.target.classList.contains('lb-media')) {
        closeLightbox();
      }
    });

    const topbar = $('.topbar');
    window.addEventListener('scroll', () => topbar.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    el.lb.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') pokeChrome();
      state.overChrome = Boolean(event.target.closest('.vp-controls, .lb-top, .lb-info'));
    });
    el.lb.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' || !event.target.closest('.vp-media')) pokeChrome();
    });

    // swipe left/right anywhere on the stage moves to the next/previous file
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
      if (state.closeModal) { state.closeModal(); return; }
      if (state.lb?.info) { toggleInfo({ fromPop: true }); return; }
      if (state.lb) { closeLightbox(); return; }
      if (state.drawerOpen) { closeDrawer({ fromPop: true }); return; }

      let path = location.pathname;
      try { path = decodeURIComponent(path); } catch { /* keep */ }
      load(path, { push: false });
    });

    document.addEventListener('keydown', (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;

      if (event.key === 'Escape') {
        // Esc that just left full screen must not also close the viewer
        if (state.lb && (fullscreenElement() || Date.now() - (state.fsExitAt || 0) < 400)) return;
        if (state.lb && state.pseudoFs) { toggleFullscreen(); return; }
        if (state.lb?.info) { toggleInfo(); return; }
        if (state.lb) { closeLightbox(); return; }
        if (state.closeModal) { state.closeModal(); return; }
        if (state.drawerOpen) { closeDrawer(); return; }
        if (typing) { event.target.blur(); return; }
        if (state.results || state.q) clearSearch();
        return;
      }

      if (state.lb) {
        pokeChrome();
        const player = state.lb.player;
        if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
          if (event.key === 'f') { event.preventDefault(); toggleFullscreen(); return; }
          if (player) {
            if (event.key === ' ' || event.key === 'k') { event.preventDefault(); player.toggle(); return; }
            if (event.key === 'j') { event.preventDefault(); player.seekBy(-10); return; }
            if (event.key === 'l') { event.preventDefault(); player.seekBy(10); return; }
            if (event.key === 'm') { event.preventDefault(); player.toggleMute(); return; }
            if (/^[0-9]$/.test(event.key)) { event.preventDefault(); player.seekTo(Number(event.key) / 10); return; }
          }
          if (event.key === 'N') { event.preventDefault(); lbNav(1); return; }
          if (event.key === 'P') { event.preventDefault(); lbNav(-1); return; }
        }
        if (event.key === 'ArrowLeft') { event.preventDefault(); lbNav(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); lbNav(1); }
        if (event.key === 'Enter') {
          event.preventDefault();
          if (state.lb.info) toggleInfo();
          else closeLightbox();
        }
        if (event.key === 'i' && !typing) { event.preventDefault(); toggleInfo(); }
        return;
      }

      if (state.drawerOpen && event.key === 'Enter' && !event.target.closest?.('button')) {
        event.preventDefault();
        closeDrawer();
        return;
      }

      if (typing) return;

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
  }

  // ---------------------------------------------------------------- boot

  function boot() {
    const savedTheme = localStorage.getItem('fs.theme');
    const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
    document.documentElement.dataset.theme = savedTheme || (prefersLight ? 'light' : 'dark');
    updateThemeIcon();

    el.sort.value = state.sort === 'name' ? 'name' : state.sort;
    el.dirBtn.classList.toggle('desc', state.desc);
    $$('#viewSeg button').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === state.view));

    bind();

    let path = location.pathname;
    try { path = decodeURIComponent(path); } catch { /* keep encoded */ }
    load(path, { push: false });
  }

  boot();
})();
