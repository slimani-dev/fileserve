// Standalone page for a public share link (no app.js import).
// It only ever talks to /s/<id>/... routes; the rest of fileserve is invisible.
(() => {
  const dataNode = document.getElementById('share-data');
  let data = {};
  try { data = JSON.parse(dataNode?.textContent || '{}'); } catch { data = {}; }

  const root = document.getElementById('share');
  const id = typeof data.id === 'string' ? data.id : '';
  const shareName = typeof data.name === 'string' && data.name ? data.name : 'Shared item';
  const isDir = Boolean(data.dir);
  const brand = data.brand && typeof data.brand === 'object' ? data.brand : {};
  const brandName = typeof brand.name === 'string' && brand.name ? brand.name : 'fileserve';
  const brandLogo = brand.logo ? '/_app/brand/logo' : '/_app/favicon.svg';
  const state = { path: '' };
  document.title = `${data.state === 'gone' ? 'Shared link' : shareName} · ${brandName}`;
  if (brand.logo) {
    const icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = '/_app/brand/logo';
  }
  if (brand.css) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/_app/brand/custom.css';
    document.head.appendChild(link);
  }

  const enc = encodeURIComponent;

  // ---------------------------------------------------------------- icons
  // Same type-icon approach as the main app, kept local so share.js stays standalone.

  const svg = (path, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;

  const I = {
    chevron: svg('<path d="m9 6 6 6-6 6"/>'),
    download: svg('<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 19.5h16"/>'),
    close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    lock: svg('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
    warning: svg('<path d="M12 3.8 21 19.8H3z"/><path d="M12 9.6v4.6"/><path d="M12 17.4h.01"/>'),
    folder: svg('<path d="M3 8.2A2.2 2.2 0 0 1 5.2 6h3.1c.6 0 1.2.2 1.6.7l1 1.2h7.9A2.2 2.2 0 0 1 21 10.1v7.7A2.2 2.2 0 0 1 18.8 20H5.2A2.2 2.2 0 0 1 3 17.8z"/>'),
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.2-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.3"/><rect x="14" y="5" width="4" height="14" rx="1.3"/></svg>',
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

  // ---------------------------------------------------------------- dom helpers

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else {
        node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children) {
      if (child === undefined || child === null || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function api(name, query = '') {
    return `/s/${enc(id)}/_api/${name}${query}`;
  }

  function zipHref() {
    return `/s/${enc(id)}/zip${state.path ? `?paths=${enc(state.path)}` : ''}`;
  }

  function fileHref(rel, download = false) {
    const parts = String(rel || '').split('/').filter(Boolean).map(enc).join('/');
    return `/s/${enc(id)}/f${parts ? `/${parts}` : ''}${download ? '?download=1' : ''}`;
  }

  function fmtTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function fmtSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
  }

  function shell(...children) {
    root.replaceChildren(...children);
  }

  function topBar({ download = null, downloadLabel = 'Download' } = {}) {
    return el('header', { class: 'share-bar' },
      el('span', { class: 'share-logo' }, el('img', { src: brandLogo, alt: '' })),
      el('div', { class: 'share-heading' },
        el('h1', { class: 'share-title', title: shareName }, shareName),
        el('p', { class: 'share-sub' }, `${isDir ? 'Shared folder' : 'Shared file'}${brandName !== 'fileserve' ? ` · ${brandName}` : ''}`),
      ),
      download
        ? el('a', { class: 's-btn filled', href: download },
          el('span', { html: I.download }),
          downloadLabel)
        : null,
    );
  }

  // ---------------------------------------------------------------- gone / locked

  function renderGone() {
    shell(
      el('div', { class: 's-center' },
        el('div', { class: 's-panel gone' },
          el('div', { class: 's-badge', html: I.warning }),
          el('h1', {}, 'This link is no longer available'),
          el('p', {}, 'It may have expired or been revoked by the person who shared it.'),
          el('p', { class: 's-hint' }, brandName),
        ),
      ),
    );
  }

  function renderLocked() {
    const input = el('input', {
      id: 'share-password',
      type: 'password',
      required: true,
      autocomplete: 'current-password',
      autofocus: true,
      placeholder: 'Password',
    });
    const error = el('p', { class: 's-error', role: 'alert' });
    const button = el('button', { class: 's-btn filled block', type: 'submit' }, 'Unlock');

    const form = el('form', {
      onsubmit: async (event) => {
        event.preventDefault();
        error.textContent = '';
        button.disabled = true;
        try {
          const res = await fetch(`/s/${enc(id)}/_unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: input.value }),
          });
          if (res.ok) { location.reload(); return; }
          const payload = await res.json().catch(() => ({}));
          error.textContent = res.status === 429
            ? 'Too many attempts. Wait a moment and try again.'
            : (payload.error || 'Wrong password');
        } catch {
          error.textContent = 'Could not reach the server';
        }
        button.disabled = false;
        input.select();
      },
    },
    el('label', { class: 's-field' }, el('span', {}, 'Password'), input),
    button,
    error,
    );

    shell(
      topBar(),
      el('div', { class: 's-center' },
        el('div', { class: 's-panel' },
          el('div', { class: 's-badge', html: I.lock }),
          el('h1', {}, 'This link is protected'),
          el('p', {}, 'Enter the password to open ',
            el('span', { class: 's-name-line' }, shareName), '.'),
          form,
        ),
      ),
    );
  }

  // ---------------------------------------------------------------- viewer

  let viewerKey = null;

  function closeViewer() {
    document.getElementById('share-viewer')?.remove();
    document.body.style.overflow = '';
    if (viewerKey) {
      document.removeEventListener('keydown', viewerKey);
      viewerKey = null;
    }
  }

  function applyShareSubs(video, lang) {
    let showing = false;
    for (const track of Array.from(video.textTracks || [])) {
      if (track.kind !== 'subtitles') continue;
      const on = !showing && lang !== 'off' && (track.language || 'und') === lang;
      track.mode = on ? 'showing' : 'disabled';
      if (on) showing = true;
    }
    try { localStorage.setItem('fs.subs', showing ? lang : 'off'); } catch { /* ignore */ }
  }

  async function loadShareSubs(video, rel, select) {
    try {
      const res = await fetch(api('subs', `?path=${enc(rel)}`), { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const subtitles = Array.isArray(data.subtitles) ? data.subtitles : [];
      if (!subtitles.length) return;
      for (const sub of subtitles) {
        if (!sub || !sub.path) continue;
        const track = document.createElement('track');
        track.kind = 'subtitles';
        track.label = sub.label || sub.lang || 'Subtitles';
        track.srclang = sub.lang || 'und';
        track.dataset.lang = sub.lang || 'und';
        track.src = api('vtt', `?path=${enc(sub.path)}`);
        video.appendChild(track);
      }
      select.hidden = false;
      select.append(el('option', { value: 'off' }, 'CC off'));
      for (const sub of subtitles) {
        select.append(el('option', { value: sub.lang || 'und' }, sub.label || sub.lang || 'Subtitles'));
      }
      let pref = 'off';
      try { pref = localStorage.getItem('fs.subs') || 'off'; } catch { /* ignore */ }
      const match = subtitles.some((sub) => (sub.lang || 'und') === pref);
      select.value = match ? pref : 'off';
      applyShareSubs(video, select.value);
    } catch { /* subtitles are optional */ }
  }

  function openViewer(entry, rel) {
    closeViewer();
    const body = el('div', { class: 'viewer-body' });
    const title = entry.name || 'File';
    const kind = entry.kind;
    const href = fileHref(rel);
    let video = null;
    let cc = null;

    if (kind === 'image') {
      body.append(el('img', { src: href, alt: title }));
    } else if (kind === 'video') {
      video = el('video', { src: href, controls: true, autoplay: true, playsinline: true });
      body.append(video);
      cc = el('select', { class: 's-cc', 'aria-label': 'Subtitles', hidden: true });
      cc.addEventListener('change', () => applyShareSubs(video, cc.value));
      loadShareSubs(video, rel, cc);
    } else if (kind === 'audio') {
      body.append(el('audio', { src: href, controls: true, autoplay: true }));
    } else if (kind === 'pdf') {
      body.append(el('iframe', { src: href, title }));
    } else if (kind === 'text' || kind === 'code') {
      const pre = el('pre', { class: 's-text' }, 'Loading…');
      body.append(pre);
      fetch(api('text', `?path=${enc(rel)}`), { cache: 'no-store' })
        .then(async (res) => { pre.textContent = res.ok ? await res.text() : 'Could not read this file.'; })
        .catch(() => { pre.textContent = 'Could not read this file.'; });
    } else {
      body.append(el('div', { class: 's-file-fallback' },
        el('span', { class: 's-glyph', html: glyph(kind) }),
        el('p', {}, 'There is no preview for this type.'),
        el('a', { class: 's-btn filled', href: fileHref(rel, true) }, 'Download'),
      ));
    }

    const viewer = el('div', { class: 'viewer', id: 'share-viewer' },
      el('div', { class: 'viewer-bar' },
        el('div', { class: 'viewer-title', title }, title),
        cc,
        el('a', { class: 's-btn', href: fileHref(rel, true) },
          el('span', { html: I.download }), 'Download'),
        el('button', { class: 's-icon', type: 'button', 'aria-label': 'Close preview', onclick: closeViewer },
          el('span', { html: I.close })),
      ),
      body,
    );
    viewer.addEventListener('click', (event) => { if (event.target === viewer) closeViewer(); });
    document.body.append(viewer);
    document.body.style.overflow = 'hidden';
    viewerKey = (event) => { if (event.key === 'Escape') closeViewer(); };
    document.addEventListener('keydown', viewerKey);
  }

  function openFile(entry, rel) {
    if (entry.kind === 'audio') {
      openShareMini(entry, rel);
      return;
    }
    const viewable = entry.view || entry.kind === 'text' || entry.kind === 'code'
      || ['image', 'video', 'pdf'].includes(entry.kind);
    if (viewable) openViewer(entry, rel);
    else window.location.href = fileHref(rel, true);
  }

  // ---------------------------------------------------------------- mini audio player

  let shareMini = null;

  function closeShareMini() {
    if (!shareMini) return;
    const { node, media } = shareMini;
    media.pause();
    media.removeAttribute('src');
    media.load();
    node.remove();
    shareMini = null;
    document.body.classList.remove('s-mini-open');
  }

  function updateShareMini() {
    if (!shareMini) return;
    const { node, media } = shareMini;
    const duration = Number.isFinite(media.duration) ? media.duration : 0;
    const seek = node.querySelector('.s-mini-seek');
    if (seek) {
      seek.max = String(Math.max(0, duration));
      seek.value = String(Math.max(0, Math.min(media.currentTime || 0, duration || 0)));
    }
    const time = node.querySelector('.s-mini-time');
    if (time) time.textContent = `${fmtTime(media.currentTime)} / ${fmtTime(duration)}`;
    const toggle = node.querySelector('.s-mini-btn.play');
    if (toggle) {
      toggle.innerHTML = media.paused ? I.play : I.pause;
      toggle.setAttribute('aria-label', media.paused ? 'Play' : 'Pause');
    }
  }

  function openShareMini(entry, rel, autoplay = true) {
    if (shareMini && shareMini.rel === rel) {
      if (autoplay) shareMini.media.play().catch(() => {});
      return;
    }
    closeShareMini();

    const media = el('audio', { src: fileHref(rel), preload: 'metadata' });
    const cover = entry.thumb
      ? el('span', { class: 's-mini-cover' }, el('img', { src: api('thumb', `?path=${enc(rel)}`), alt: '' }))
      : el('span', { class: 's-mini-cover', html: glyph('audio') });

    const node = el('div', { class: 's-mini', id: 's-mini' },
      media,
      el('div', { class: 's-mini-top' },
        cover,
        el('span', { class: 's-mini-text' },
          el('span', { class: 's-mini-name', title: entry.name || shareName }, entry.name || shareName),
          el('span', { class: 's-mini-sub' }, 'Audio'),
        ),
        el('button', { class: 's-mini-btn play', type: 'button', 'aria-label': 'Play', onclick: () => {
          if (media.paused || media.ended) media.play().catch(() => {});
          else media.pause();
        } }, el('span', { html: I.play })),
        el('button', { class: 's-mini-btn', type: 'button', 'aria-label': 'Close player', onclick: closeShareMini },
          el('span', { html: I.close })),
      ),
      el('div', { class: 's-mini-bottom' },
        el('input', {
          class: 's-mini-seek',
          type: 'range',
          min: 0,
          max: 0,
          step: 0.05,
          value: 0,
          'aria-label': 'Seek',
          oninput: (event) => { media.currentTime = Number(event.target.value) || 0; updateShareMini(); },
        }),
        el('span', { class: 's-mini-time' }, '0:00 / 0:00'),
      ),
      el('div', { class: 's-mini-error', hidden: true },
        el('span', {}, "Can't play this file"),
        el('a', { class: 's-mini-dl', href: fileHref(rel, true), download: true }, 'Download'),
      ),
    );

    ['timeupdate', 'play', 'pause', 'loadedmetadata', 'durationchange', 'ended'].forEach((type) => {
      media.addEventListener(type, updateShareMini);
    });

    let failed = false;
    const fail = () => {
      if (failed) return;
      failed = true;
      clearTimeout(timer);
      media.pause();
      const bottom = node.querySelector('.s-mini-bottom');
      const error = node.querySelector('.s-mini-error');
      const play = node.querySelector('.s-mini-btn.play');
      if (bottom) bottom.hidden = true;
      if (error) error.hidden = false;
      if (play) play.disabled = true;
    };
    const timer = setTimeout(() => {
      if (!Number.isFinite(media.duration) || media.duration === 0) fail();
    }, 8000);
    media.addEventListener('loadedmetadata', () => clearTimeout(timer));
    media.addEventListener('canplay', () => clearTimeout(timer));
    media.addEventListener('error', () => { clearTimeout(timer); fail(); });

    document.body.append(node);
    document.body.classList.add('s-mini-open');
    shareMini = { node, media, rel, entry };
    if (autoplay) media.play().catch(() => {});
    updateShareMini();
  }

  // ---------------------------------------------------------------- file share

  function renderFile() {
    const kind = data.kind || 'other';
    const doc = kind === 'pdf' || kind === 'text' || kind === 'code';
    const preview = el('div', { class: `s-preview${doc ? ' doc' : ''}` });
    const href = fileHref('');

    if (kind === 'image') preview.append(el('img', { src: href, alt: shareName }));
    else if (kind === 'video') preview.append(el('video', { src: href, controls: true, playsinline: true }));
    else if (kind === 'audio') {
      const entry = { name: shareName, kind: 'audio' };
      preview.classList.add('s-audio-file');
      preview.append(el('div', { class: 's-audio-hero' },
        el('span', { class: 's-glyph', html: glyph('audio') }),
        el('h2', {}, shareName),
        el('p', {}, 'Shared audio · use the player at the bottom'),
        el('button', {
          class: 's-btn filled',
          type: 'button',
          onclick: () => openShareMini(entry, '', true),
        }, 'Play'),
      ));
      shell(
        topBar({ download: fileHref('', true) }),
        el('div', { class: 'share-body' }, preview),
      );
      openShareMini(entry, '', false);
      return;
    }
    else if (kind === 'pdf') preview.append(el('iframe', { src: href, title: shareName }));
    else if (kind === 'text' || kind === 'code') {
      const pre = el('pre', { class: 's-text' }, 'Loading…');
      preview.append(pre);
      fetch(api('text', '?path='), { cache: 'no-store' })
        .then(async (res) => { pre.textContent = res.ok ? await res.text() : 'Could not read this file.'; })
        .catch(() => { pre.textContent = 'Could not read this file.'; });
    } else {
      preview.append(el('div', { class: 's-file-fallback' },
        el('span', { class: 's-glyph', html: glyph(kind) }),
        el('p', {}, 'There is no preview for this type.'),
        el('a', { class: 's-btn filled', href: fileHref('', true) }, 'Download'),
      ));
    }

    shell(
      topBar({ download: fileHref('', true) }),
      el('div', { class: 'share-body' }, preview),
    );
  }

  // ---------------------------------------------------------------- folder share

  function renderList(payload) {
    const crumbs = Array.isArray(payload.crumbs) && payload.crumbs.length
      ? payload.crumbs
      : [{ name: shareName, path: '' }];

    const crumbRow = el('nav', { class: 's-crumbs', 'aria-label': 'Breadcrumb' });
    crumbs.forEach((crumb, index) => {
      if (index) crumbRow.append(el('span', { class: 's-crumb-sep', html: I.chevron }));
      const last = index === crumbs.length - 1;
      crumbRow.append(el('button', {
        class: 's-crumb',
        type: 'button',
        title: crumb.name || '/',
        'aria-current': last ? 'page' : null,
        onclick: last ? null : () => openFolder(crumb.path),
      }, crumb.name || '/'));
    });

    const grid = el('div', { class: 's-grid' });
    for (const entry of payload.entries || []) {
      const entryIsDir = Boolean(entry.dir);
      const kind = entryIsDir ? 'dir' : (entry.kind || 'other');
      const card = el('button', {
        class: `s-card k-${kind}${entryIsDir ? ' dir' : ''}`,
        type: 'button',
        title: entry.name,
        onclick: () => (entryIsDir ? openFolder(entry.path) : openFile(entry, entry.path)),
      });

      card.append(el('span', { class: 's-card-head' },
        el('span', { class: 's-type', html: glyph(kind) }),
        el('span', { class: 's-name' }, entry.name),
      ));

      const thumb = el('span', { class: 's-thumb' });
      if (!entryIsDir && entry.thumb) {
        thumb.append(el('img', {
          src: api('thumb', `?path=${enc(entry.path)}`),
          alt: '',
          loading: 'lazy',
          decoding: 'async',
        }));
      } else {
        thumb.append(el('span', { class: 's-glyph', html: glyph(kind) }));
      }
      if (!entryIsDir && entry.ext) {
        thumb.append(el('span', { class: 's-ext' }, String(entry.ext).slice(0, 5)));
      }
      card.append(thumb);
      grid.append(card);
    }

    shell(
      topBar({ download: zipHref(), downloadLabel: 'Download all' }),
      el('div', { class: 'share-body' },
        crumbRow,
        (payload.entries || []).length ? grid : el('div', { class: 's-empty' }, 'This folder is empty.'),
      ),
    );
  }

  function renderError(message) {
    shell(
      topBar(),
      el('div', { class: 'share-body' },
        el('div', { class: 's-note s-error' }, message || 'Could not load this folder.'),
      ),
    );
  }

  async function openFolder(path) {
    state.path = path || '';
    const query = state.path ? `?path=${enc(state.path)}` : '';
    try {
      history.replaceState(null, '', `/s/${enc(id)}${query}`);
    } catch { /* file:// or similar */ }

    shell(
      topBar(),
      el('div', { class: 'share-body' },
        el('div', { class: 's-note' }, 'Loading…'),
      ),
    );
    try {
      const res = await fetch(api('list', query), { cache: 'no-store' });
      if (!res.ok) {
        renderError(res.status === 404 ? 'That folder is no longer available.' : 'Could not load this folder.');
        return;
      }
      renderList(await res.json());
    } catch {
      renderError('Could not reach the server.');
    }
  }

  // ---------------------------------------------------------------- boot

  if (data.state === 'gone') {
    renderGone();
    return;
  }
  if (data.state === 'locked') {
    renderLocked();
    return;
  }
  if (!isDir) {
    renderFile();
    return;
  }
  const initial = new URLSearchParams(location.search).get('path') || '';
  openFolder(initial);
})();
