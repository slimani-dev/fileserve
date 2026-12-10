import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { lookup, isViewable, isTextual } from './mime.js';
import { detectTools } from './tools.js';
import { createThumbnailer } from './thumbs.js';
import { resolveSystemIcon, iconContentType } from './icons.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, '..', 'public');
const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '__pycache__', '.cache', '.DS_Store']);

const TEXT_LIMIT = 512 * 1024;
const LIST_LIMIT = 150;
const LIST_MAX = 1000;
const SANDBOXED_EXTS = new Set(['html', 'htm', 'xhtml', 'svg', 'svgz']);
const SANDBOX_CSP = 'sandbox allow-scripts allow-popups allow-forms';
const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function clientIP(req) {
  const raw = req.socket?.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

function contentDisposition(name) {
  const ascii = String(name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function withCharset(type) {
  if (/^text\//.test(type)) return `${type}; charset=utf-8`;
  if (['application/json', 'application/xml', 'application/javascript', 'image/svg+xml', 'application/x-yaml'].includes(type)) {
    return `${type}; charset=utf-8`;
  }
  return type;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export function createApp(options) {
  const root = fs.realpathSync(options.root);
  const showHidden = Boolean(options.all);
  const thumbsOn = options.thumbs !== false;
  const cors = Boolean(options.cors);
  const indexMode = Boolean(options.index);
  const version = options.version || '1.0.0';
  const tools = detectTools();
  const thumbs = createThumbnailer({ tools, enabled: thumbsOn });
  const token = crypto.randomBytes(18).toString('base64url');
  const sockets = new Set();
  let stopped = false;
  let stoppingFromWeb = false;

  thumbs.prune().catch(() => {});

  const shellTemplate = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const shell = shellTemplate.replaceAll('__STOP_TOKEN__', token);

  const assets = new Map();
  for (const name of ['style.css', 'app.js', 'favicon.svg']) {
    try {
      const buf = fs.readFileSync(path.join(PUBLIC, name));
      assets.set(name, {
        buf,
        gz: zlib.gzipSync(buf),
        type: name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : 'image/svg+xml',
        etag: `"${crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 16)}"`,
      });
    } catch { /* missing asset */ }
  }

  const rootName = path.basename(root) || root;

  // ---------- helpers ----------

  function send(res, req, status, body, type, extra = {}) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    res.writeHead(status, {
      'Content-Type': type,
      'Content-Length': buf.length,
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  }

  function sendJSON(res, req, status, data, extra = {}) {
    send(res, req, status, JSON.stringify(data), 'application/json; charset=utf-8', {
      'Cache-Control': 'no-store',
      ...extra,
    });
  }

  function fail(res, req, status, message) {
    sendJSON(res, req, status, { error: message }, {});
  }

  function notFoundPage(res, req) {
    const body = `<!doctype html><meta charset="utf-8"><title>Not found</title>
<style>body{font:15px/1.6 system-ui,sans-serif;background:#0b0d12;color:#e8ecf6;display:grid;place-items:center;height:100vh;margin:0}
a{color:#7c9cff;text-decoration:none}a:hover{text-decoration:underline}div{text-align:center}</style>
<div><h1 style="font-size:22px;margin:0 0 8px">404 — not found</h1>
<p style="color:#8e97ac">This file or folder does not exist.</p>
<p><a href="/">← back to ${escapeHtml(rootName)}</a></p></div>`;
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function safeJoin(rel) {
    if (rel.includes('\0')) return null;
    const cleaned = rel.replace(/^[/\\]+/, '');
    const full = path.resolve(root, cleaned);
    if (full === root) return full;
    return full.startsWith(root + path.sep) ? full : null;
  }

  async function statOrNull(target) {
    try { return await fsp.stat(target); } catch { return null; }
  }

  // Resolve a request path to a real path inside root. Symbolic links (the
  // target itself or any folder on the way) resolve elsewhere and are refused;
  // hard links are ordinary entries and pass.
  async function resolveReal(rel) {
    const full = safeJoin(rel);
    if (!full) return null;
    let real;
    try { real = await fsp.realpath(full); } catch { return null; }
    if (real !== full) return null;
    const st = await statOrNull(full);
    return st ? { full, st } : null;
  }

  function relParam(url) {
    return (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
  }

  function streamFile(req, res, file, size, type, extra = {}) {
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': size,
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  function crumbsFor(rel) {
    const out = [{ name: '/', path: '' }];
    if (!rel) return out;
    let acc = '';
    for (const segment of rel.split('/')) {
      acc = acc ? `${acc}/${segment}` : segment;
      out.push({ name: segment, path: acc });
    }
    return out;
  }

  function entryFor(full, rel, st) {
    const name = path.basename(full);
    const isDir = st.isDirectory();
    const info = isDir ? null : lookup(name);
    return {
      name,
      path: rel,
      dir: isDir,
      size: isDir ? null : st.size,
      mtime: st.mtimeMs,
      kind: isDir ? 'dir' : info.kind,
      mime: isDir ? null : info.mime,
      ext: isDir ? null : info.ext,
      thumb: !isDir && thumbs.supports(info.kind, name),
      view: !isDir && isViewable(info),
      items: null,
    };
  }

  async function dirItems(full) {
    try {
      const dirents = await fsp.readdir(full, { withFileTypes: true });
      return dirents.filter((d) => !d.isSymbolicLink() && (showHidden || !d.name.startsWith('.'))).length;
    } catch {
      return null;
    }
  }

  function features() {
    return {
      thumbs: thumbsOn,
      stop: true,
      engine: thumbs.engineLabel(),
      version,
      repo: options.repoUrl || null,
      update: options.getUpdate?.() || null,
    };
  }

  // ---------- api handlers ----------

  async function apiList(res, req, url) {
    const rel = relParam(url);
    const found = await resolveReal(rel);
    if (!found || !found.st.isDirectory()) return fail(res, req, 404, 'Folder not found');
    const { full } = found;

    let dirents = [];
    try { dirents = await fsp.readdir(full, { withFileTypes: true }); }
    catch { return fail(res, req, 403, 'Cannot read folder'); }

    // Filter and order by name before touching any inode, so a page of a huge
    // folder only costs the stats of that page.
    const visible = dirents
      .filter((d) => !d.isSymbolicLink() && (showHidden || !d.name.startsWith('.')))
      .sort((a, b) => (a.isDirectory() !== b.isDirectory()
        ? (a.isDirectory() ? -1 : 1)
        : nameCollator.compare(a.name, b.name)));

    const total = visible.length;
    const dirCount = visible.filter((d) => d.isDirectory()).length;
    const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0));
    const limit = Math.min(Math.max(1, Math.floor(Number(url.searchParams.get('limit')) || LIST_LIMIT)), LIST_MAX);
    const slice = visible.slice(offset, offset + limit);

    const entries = (await Promise.all(slice.map(async (dirent) => {
      const childFull = path.join(full, dirent.name);
      let childStat;
      try { childStat = await fsp.lstat(childFull); } catch { return null; }
      if (childStat.isSymbolicLink()) return null;
      const childRel = rel ? `${rel}/${dirent.name}` : dirent.name;
      const entry = entryFor(childFull, childRel, childStat);
      if (entry.dir) entry.items = await dirItems(childFull);
      return entry;
    }))).filter(Boolean);

    const next = offset + slice.length;
    sendJSON(res, req, 200, {
      path: rel,
      parent: rel ? rel.split('/').slice(0, -1).join('/') : null,
      crumbs: crumbsFor(rel),
      entries,
      offset,
      total,
      nextOffset: next < total ? next : null,
      totals: { items: total, dirs: dirCount, files: total - dirCount },
      root: { name: rootName, path: '' },
      features: features(),
    });
  }

  async function apiMeta(res, req, url) {
    const found = await resolveReal(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const { full } = found;
    const info = lookup(path.basename(full));
    if (!['image', 'video', 'audio', 'pdf'].includes(info.kind)) return sendJSON(res, req, 200, {});
    const meta = await thumbs.meta(full, info.kind, path.basename(full));
    sendJSON(res, req, 200, meta || {});
  }

  async function apiThumb(res, req, url) {
    if (!thumbsOn) return fail(res, req, 404, 'Thumbnails are disabled');
    const found = await resolveReal(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const { full, st } = found;

    const info = lookup(path.basename(full));
    if (!thumbs.supports(info.kind, path.basename(full))) return fail(res, req, 415, 'No thumbnail for this type');

    const result = await thumbs.get(full, info.kind, path.basename(full));
    if (!result) return fail(res, req, 415, 'Thumbnail could not be generated');

    return sendGenerated(req, res, result, st, {
      'X-Thumb-Meta': encodeURIComponent(JSON.stringify(result.meta || {})),
    });
  }

  // Stream a generated (cached) image or a passthrough original; never buffer it.
  async function sendGenerated(req, res, result, st, extra = {}) {
    if (result.passthrough) {
      return streamFile(req, res, result.file, st.size, result.contentType, {
        'Cache-Control': 'public, max-age=86400',
        'Last-Modified': st.mtime.toUTCString(),
        'Content-Security-Policy': SANDBOX_CSP,
      });
    }
    const out = await statOrNull(result.file);
    if (!out) return fail(res, req, 500, 'Generated image is missing');
    const etag = `"t-${result.file.split('/').pop()}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=86400' });
      return res.end();
    }
    return streamFile(req, res, result.file, out.size, result.contentType, {
      'Cache-Control': 'public, max-age=86400',
      ETag: etag,
      ...extra,
    });
  }

  async function apiPreview(res, req, url) {
    if (!thumbsOn) return fail(res, req, 404, 'Previews are disabled');
    const found = await resolveReal(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const { full, st } = found;
    const info = lookup(path.basename(full));
    if (info.kind !== 'image') return fail(res, req, 415, 'Previews are for images');
    const result = await thumbs.preview(full, path.basename(full));
    if (!result) return fail(res, req, 415, 'Preview could not be generated');
    return sendGenerated(req, res, result, st);
  }

  async function apiText(res, req, url) {
    const found = await resolveReal(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const { full, st } = found;

    const info = lookup(path.basename(full));
    if (!isTextual(info)) return fail(res, req, 415, 'Not a text file');

    const max = Math.min(Number(url.searchParams.get('max')) || TEXT_LIMIT, TEXT_LIMIT);
    const length = Math.min(st.size, max);
    const handle = await fsp.open(full, 'r');
    try {
      const buf = Buffer.alloc(length);
      await handle.read(buf, 0, length, 0);
      const text = buf.toString('utf8').replace(/^\uFEFF/, '');
      send(res, req, 200, text, 'text/plain; charset=utf-8', {
        'Cache-Control': 'no-store',
        'X-Truncated': String(st.size > length),
      });
    } finally {
      await handle.close();
    }
  }

  async function apiIcon(res, req, url) {
    const kind = url.searchParams.get('kind') || 'other';
    const file = resolveSystemIcon(kind);
    if (!file) return fail(res, req, 404, 'No system icon');
    try {
      const buf = await fsp.readFile(file);
      send(res, req, 200, buf, iconContentType(file), {
        'Cache-Control': 'public, max-age=604800',
      });
    } catch {
      fail(res, req, 404, 'Icon unreadable');
    }
  }

  async function apiSearch(res, req, url) {
    const q = (url.searchParams.get('q') || '').trim();
    if (!q) return fail(res, req, 400, 'Empty query');
    const rel = relParam(url);
    const found = await resolveReal(rel);
    if (!found || !found.st.isDirectory()) return fail(res, req, 404, 'Folder not found');
    const base = found.full;

    const needle = q.toLowerCase();
    const started = Date.now();
    const limit = 300;
    const timeLimit = 2500;
    const maxDepth = 12;
    const out = [];
    const queue = [{ dir: base, rel, depth: 0 }];
    let scanned = 0;
    let truncated = false;

    while (queue.length) {
      if (out.length >= limit || Date.now() - started > timeLimit) { truncated = true; break; }
      const job = queue.shift();
      let dirents;
      try { dirents = await fsp.readdir(job.dir, { withFileTypes: true }); }
      catch { continue; }

      for (const dirent of dirents) {
        if (!showHidden && dirent.name.startsWith('.')) continue;
        const childFull = path.join(job.dir, dirent.name);
        let st;
        try { st = await fsp.lstat(childFull); } catch { continue; }
        if (st.isSymbolicLink()) continue;
        const isDir = st.isDirectory();
        if (isDir && SKIP_DIRS.has(dirent.name)) continue;
        scanned += 1;
        const childRel = job.rel ? `${job.rel}/${dirent.name}` : dirent.name;

        if (dirent.name.toLowerCase().includes(needle)) {
          const entry = entryFor(childFull, childRel, st);
          entry.parent = job.rel;
          out.push(entry);
          if (out.length >= limit) { truncated = true; break; }
        }

        if (isDir && job.depth < maxDepth) {
          queue.push({ dir: childFull, rel: childRel, depth: job.depth + 1 });
        }
      }
    }

    sendJSON(res, req, 200, {
      query: q,
      path: rel,
      entries: out,
      scanned,
      truncated,
      ms: Date.now() - started,
      totals: { items: out.length },
      crumbs: crumbsFor(rel),
      root: { name: rootName, path: '' },
      features: features(),
    });
  }

  function tokenOk(req) {
    const a = Buffer.from(String(req.headers['x-stop-token'] || ''));
    const b = Buffer.from(token);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  // Delete everything inside the served folder, keeping the folder itself.
  // fs.rm removes a symlink as a link and never follows it out of the root.
  async function apiWipe(res, req) {
    if (req.method !== 'POST') return fail(res, req, 405, 'Use POST');
    if (!tokenOk(req)) return fail(res, req, 403, 'Missing or invalid token');
    let confirm = '';
    try { confirm = decodeURIComponent(String(req.headers['x-confirm-name'] || '')); } catch { confirm = ''; }
    if (confirm !== rootName) return fail(res, req, 400, 'The folder name does not match');

    let names;
    try { names = await fsp.readdir(root); } catch { return fail(res, req, 500, 'Cannot read the folder'); }
    let removed = 0;
    const failed = [];
    for (const name of names) {
      try {
        await fsp.rm(path.join(root, name), { recursive: true, force: true });
        removed += 1;
      } catch (err) {
        failed.push(`${name}: ${err.code || err.message}`);
      }
    }
    options.onWipe?.({ ip: clientIP(req), removed, failed: failed.length });
    sendJSON(res, req, failed.length ? 500 : 200, { ok: !failed.length, removed, failed });
  }

  function apiStop(res, req) {
    if (req.method !== 'POST') return fail(res, req, 405, 'Use POST');
    if (!tokenOk(req)) return fail(res, req, 403, 'Missing or invalid stop token');

    stoppingFromWeb = true;
    sendJSON(res, req, 200, { ok: true, message: 'Server is stopping' });
    const ip = clientIP(req);
    setTimeout(() => {
      if (!stopped) {
        stopped = true;
        options.onStop?.({ via: 'web', ip });
        for (const socket of sockets) socket.destroy();
        server.close(() => {});
      }
    }, 120);
  }

  // ---------- static ----------

  async function serveFile(req, res, full, download) {
    let real;
    try { real = await fsp.realpath(full); } catch { return notFoundPage(res, req); }
    if (real !== full) return notFoundPage(res, req);
    const st = await statOrNull(full);
    if (!st || !st.isFile()) return notFoundPage(res, req);

    const base = path.basename(full);
    const info = lookup(base);
    const type = withCharset(info.mime);
    const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;

    const headers = {
      'Content-Type': type,
      'Last-Modified': st.mtime.toUTCString(),
      ETag: etag,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': download ? 'private, max-age=0' : 'no-cache',
    };
    if (download) headers['Content-Disposition'] = contentDisposition(base);
    else if (SANDBOXED_EXTS.has(info.ext)) headers['Content-Security-Policy'] = SANDBOX_CSP;

    if (!download && req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
      return res.end();
    }

    if (st.size === 0) {
      headers['Content-Length'] = 0;
      res.writeHead(200, headers);
      return res.end();
    }

    let start = 0;
    let end = st.size - 1;
    let status = 200;
    const range = req.headers.range;

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      let valid = Boolean(match);
      if (match) {
        if (match[1] === '') {
          const suffix = Number(match[2]);
          if (suffix > 0) start = Math.max(0, st.size - suffix);
          else valid = false;
        } else {
          start = Number(match[1]);
          if (match[2] !== '') end = Math.min(Number(match[2]), st.size - 1);
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= st.size) valid = false;
      }

      if (!valid) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }

      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
      headers['Content-Length'] = end - start + 1;
    } else {
      headers['Content-Length'] = st.size;
    }

    res.writeHead(status, headers);
    if (req.method === 'HEAD') return res.end();

    const stream = fs.createReadStream(full, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  function serveAsset(req, res, name) {
    const asset = assets.get(name);
    if (!asset) return notFoundPage(res, req);

    if (req.headers['if-none-match'] === asset.etag) {
      res.writeHead(304, { ETag: asset.etag, 'Cache-Control': 'public, max-age=0, must-revalidate' });
      return res.end();
    }

    const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) && asset.gz;
    const body = gzip ? asset.gz : asset.buf;
    const headers = {
      'Content-Type': withCharset(asset.type),
      'Content-Length': body.length,
      'Cache-Control': 'public, max-age=0, must-revalidate',
      ETag: asset.etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (gzip) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function sendShell(res, req) {
    const body = Buffer.from(shell);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  async function servePath(req, res, url) {
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return fail(res, req, 400, 'Malformed path');
    }

    const download = ['1', 'true', 'yes'].includes(String(url.searchParams.get('download') || '').toLowerCase());
    const rel = pathname.replace(/^\/+/, '');
    const found = await resolveReal(rel);
    if (!found) return notFoundPage(res, req);
    const { full, st } = found;

    if (st.isDirectory()) {
      if (!url.pathname.endsWith('/')) {
        res.writeHead(301, { Location: `${url.pathname}/${url.search}` });
        return res.end();
      }
      if (indexMode) {
        const indexFile = path.join(full, 'index.html');
        const indexStat = await statOrNull(indexFile);
        if (indexStat && indexStat.isFile()) return serveFile(req, res, indexFile, false);
      }
      return sendShell(res, req);
    }

    return serveFile(req, res, full, download);
  }

  // ---------- request dispatcher ----------

  async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return fail(res, req, 400, 'Bad request');
    }

    if (cors) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Stop-Token, X-Confirm-Name');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, X-Thumb-Meta');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const { pathname } = url;

    if (pathname === '/favicon.ico') {
      const asset = assets.get('favicon.svg');
      if (asset) return send(res, req, 200, asset.buf, 'image/svg+xml', { 'Cache-Control': 'public, max-age=86400' });
      return res.writeHead(204).end();
    }

    if (pathname.startsWith('/_app/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
      return serveAsset(req, res, pathname.slice('/_app/'.length));
    }

    if (pathname.startsWith('/_api/')) {
      const route = pathname.slice('/_api/'.length);
      try {
        switch (route) {
          case 'list':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiList(res, req, url);
          case 'meta':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiMeta(res, req, url);
          case 'thumb':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiThumb(res, req, url);
          case 'text':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiText(res, req, url);
          case 'icon':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiIcon(res, req, url);
          case 'search':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiSearch(res, req, url);
          case 'preview':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiPreview(res, req, url);
          case 'stop':
            return apiStop(res, req);
          case 'wipe':
            return await apiWipe(res, req);
          default:
            return fail(res, req, 404, 'Unknown API endpoint');
        }
      } catch (err) {
        return fail(res, req, 500, err.message || 'Server error');
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return fail(res, req, 405, 'Method not allowed');
    }

    return servePath(req, res, url);
  }

  const server = http.createServer((req, res) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      if (!options.onLog) return;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      options.onLog({
        method: req.method,
        url: req.url,
        status: res.statusCode,
        ms,
        ip: clientIP(req),
        bytes: Number(res.getHeader('Content-Length')) || 0,
      });
    });
    handle(req, res).catch((err) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Server error: ${err.message}`);
      } else {
        res.destroy();
      }
    });
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  });

  function stop(reason = {}) {
    if (stopped) return;
    stopped = true;
    for (const socket of sockets) socket.destroy();
    server.close(() => {});
    options.onStop?.(reason);
  }

  return {
    server,
    root,
    rootName,
    token,
    tools,
    thumbs,
    stop,
    get stopping() { return stopped || stoppingFromWeb; },
    assetsLoaded: assets.size,
  };
}
