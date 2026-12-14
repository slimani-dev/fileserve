import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

import { lookup, isViewable, isTextual } from './mime.js';
import { detectTools } from './tools.js';
import { createThumbnailer } from './thumbs.js';
import { resolveSystemIcon, iconContentType } from './icons.js';
import {
  SESSION_COOKIE,
  createLoginThrottle,
  createSession,
  hashPassword,
  parseCookies,
  verifyPassword,
  verifySession,
} from './auth.js';
import { createShareStore, createMemoryStore, SHARE_EXPIRIES } from './shares.js';
import { ZipWriter, responseWriter, methodFor } from './zip.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, '..', 'public');
const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '__pycache__', '.cache', '.DS_Store']);

const TEXT_LIMIT = 512 * 1024;
const LIST_LIMIT = 150;
const LIST_MAX = 1000;
const SANDBOXED_EXTS = new Set(['html', 'htm', 'xhtml', 'svg', 'svgz']);
const SANDBOX_CSP = 'sandbox allow-scripts allow-popups allow-forms';
const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const PART_SUFFIX = '.fileserve-part';
const BODY_LIMIT = 64 * 1024;
const EDIT_MAX_BYTES = 5 * 1024 * 1024;
const CHUNK_MAX_BYTES = 100 * 1024 * 1024;
const FEATURE_DEFAULTS = {
  upload: false,
  mkdir: false,
  rename: false,
  copy: false,
  move: false,
  delete: false,
  edit: false,
  share: false,
  stop: true,
  wipe: false,
};

function isPartName(name) {
  return name.endsWith(PART_SUFFIX);
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function tokensEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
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

  const feats = { ...FEATURE_DEFAULTS, ...(options.features || {}) };
  const auth = options.auth || {};
  const authOn = Boolean(auth.passwordHash);
  const authUser = typeof auth.username === 'string' ? auth.username : '';
  const trustProxy = Boolean(options.trustProxy);
  const publicUrlRaw = typeof options.publicUrl === 'string' && options.publicUrl
    ? options.publicUrl
    : null;
  const publicUrl = publicUrlRaw ? publicUrlRaw.replace(/\/+$/, '') : null;
  const publicSecure = /^https:/i.test(publicUrl || '');
  const maxUpload = Number.isInteger(options.maxUpload) && options.maxUpload > 0
    ? options.maxUpload
    : null;
  // Without a saved secret a restart logs everyone out. The CLI saves the secret
  // it generates; this fallback keeps direct createApp() callers working.
  const sessionSecret = auth.secret || crypto.randomBytes(32).toString('base64url');
  const throttle = createLoginThrottle();
  const shareThrottle = createLoginThrottle();
  const warn = typeof options.onWarn === 'function' ? options.onWarn : () => {};

  // Trusted-proxy authentication (Authelia, Authentik, oauth2-proxy…). The
  // header is only ever read when trustProxy is on; otherwise it is ignored.
  const proxyHeaderName = trustProxy && typeof auth.proxyHeader === 'string'
    ? auth.proxyHeader.trim()
    : '';
  const authRequired = authOn || Boolean(proxyHeaderName);
  if (!trustProxy && typeof auth.proxyHeader === 'string' && auth.proxyHeader.trim()) {
    warn(`auth.proxyHeader "${auth.proxyHeader.trim()}" is ignored because trustProxy is off`);
  }

  // Share store: memory by default, sqlite when configured. node:sqlite is a
  // dynamic import, so a Node without it still starts (and falls back to memory).
  const sharesConfig = options.shares && typeof options.shares === 'object' ? options.shares : {};
  let shareStore = null;
  let shareStoreKind = sharesConfig.store === 'sqlite' ? 'sqlite' : 'memory';
  let sharesReady;
  if (shareStoreKind === 'sqlite') {
    sharesReady = createShareStore(sharesConfig, { onWarn: warn })
      .then((store) => {
        shareStore = store;
        shareStoreKind = store.kind;
      })
      .catch((err) => {
        warn?.(`shares: sqlite unavailable (${err?.message || err}); using memory instead`);
        shareStore = createMemoryStore();
        shareStoreKind = 'memory';
      });
  } else {
    shareStore = createMemoryStore();
    sharesReady = Promise.resolve();
  }

  async function getShareStore() {
    await sharesReady;
    return shareStore;
  }

  let sharesClosed = false;
  async function closeShares() {
    await sharesReady;
    if (sharesClosed) return;
    sharesClosed = true;
    try { shareStore?.close?.(); } catch { /* already closed */ }
  }

  function clientIP(req) {
    if (trustProxy) {
      const cf = req.headers['cf-connecting-ip'];
      if (cf) return String(cf).split(',')[0].trim();
      const forwarded = req.headers['x-forwarded-for'];
      if (forwarded) return String(forwarded).split(',')[0].trim();
    }
    const raw = req.socket?.remoteAddress || '';
    return raw.replace(/^::ffff:/, '');
  }

  thumbs.prune().catch(() => {});

  const shellTemplate = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const shell = shellTemplate.replaceAll('__STOP_TOKEN__', token);

  let shareTemplate = '<!doctype html><meta charset="utf-8"><title>Shared files</title><div id="share"></div><script id="share-data" type="application/json">__SHARE_DATA__</script><script src="/_app/share.js"></script>';
  try {
    shareTemplate = fs.readFileSync(path.join(PUBLIC, 'share.html'), 'utf8');
  } catch { /* fall back to the tiny page above */ }

  const assets = new Map();
  for (const name of ['style.css', 'app.js', 'share.js', 'favicon.svg']) {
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

  // Optional branding: a logo file and a CSS file named in the config. Both are
  // read once at startup and served with an ETag; only these two routes exist.
  const brandingConfig = options.branding && typeof options.branding === 'object' ? options.branding : {};
  const brandName = typeof brandingConfig.name === 'string' ? brandingConfig.name.trim() : '';
  const brandAssets = new Map();
  function loadBrandAsset(key, file, forcedType) {
    if (typeof file !== 'string' || !file) return;
    try {
      const buf = fs.readFileSync(file);
      const type = forcedType || lookup(path.basename(file)).mime || 'application/octet-stream';
      brandAssets.set(key, {
        buf,
        type,
        etag: `"b-${crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 16)}"`,
      });
    } catch (err) {
      warn(`branding ${key}: cannot read ${file} (${err.code || err.message})`);
    }
  }
  loadBrandAsset('logo', brandingConfig.logo);
  loadBrandAsset('css', brandingConfig.css, 'text/css');

  const rootName = path.basename(root) || root;

  sweepStaleParts().catch(() => {});
  const partSweepTimer = setInterval(() => { sweepStaleParts().catch(() => {}); }, 60 * 60 * 1000);
  partSweepTimer.unref?.();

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
    if (isPartName(path.basename(full))) return null;
    let real;
    try { real = await fsp.realpath(full); } catch { return null; }
    if (real !== full) return null;
    const st = await statOrNull(full);
    return st ? { full, st } : null;
  }

  // Same rules, but relative to an arbitrary base directory (a shared folder).
  // Absolute paths and anything that escapes the base are refused, and no
  // symbolic link is ever followed.
  async function resolveInside(base, rel) {
    if (typeof rel !== 'string' || rel.includes('\0')) return null;
    if (rel.startsWith('/') || rel.startsWith('\\')) return null;
    const cleaned = rel.replace(/\/+$/, '');
    const full = cleaned ? path.resolve(base, cleaned) : base;
    if (full !== base && !full.startsWith(base + path.sep)) return null;
    if (isPartName(path.basename(full))) return null;
    let real;
    try { real = await fsp.realpath(full); } catch { return null; }
    if (real !== full) return null;
    const st = await statOrNull(full);
    return st ? { full, st } : null;
  }

  function relParam(url) {
    return (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
  }

  // ---------- auth, csrf, bodies, write helpers ----------

  // https when the public URL is https, or when a trusted proxy says so.
  function requestSecure(req) {
    if (publicSecure) return true;
    if (trustProxy) {
      const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
      if (proto === 'https') return true;
    }
    return Boolean(req.socket?.encrypted);
  }

  function cookieString(req, value, maxAge = Math.floor(30 * 24 * 60 * 60)) {
    const parts = [`${SESSION_COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`];
    if (requestSecure(req)) parts.push('Secure');
    return parts.join('; ');
  }

  // ---------- share cookies (password-protected links) ----------

  function shareCookieName(id) {
    return `fs_share_${id}`;
  }

  function shareMac(id, expires) {
    return crypto.createHmac('sha256', sessionSecret).update(`share.${id}.${expires}`).digest('base64url');
  }

  function shareCookieValue(id, expires) {
    return `${expires}.${shareMac(id, expires)}`;
  }

  function shareUnlocked(req, id) {
    const cookies = parseCookies(req.headers.cookie);
    const value = cookies[shareCookieName(id)];
    if (typeof value !== 'string') return false;
    const dot = value.indexOf('.');
    if (dot <= 0) return false;
    const expiresText = value.slice(0, dot);
    if (!/^\d{1,16}$/.test(expiresText)) return false;
    const expires = Number(expiresText);
    if (!Number.isSafeInteger(expires) || expires <= Date.now()) return false;
    return tokensEqual(value.slice(dot + 1), shareMac(id, expires));
  }

  function shareCookieString(req, id, maxAge) {
    const parts = [
      `${shareCookieName(id)}=${shareCookieValue(id, Date.now() + maxAge * 1000)}`,
      `Path=/s/${id}`,
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${maxAge}`,
    ];
    if (requestSecure(req)) parts.push('Secure');
    return parts.join('; ');
  }

  function sessionOk(req) {
    if (!authOn) return true;
    const cookies = parseCookies(req.headers.cookie);
    return verifySession(cookies[SESSION_COOKIE], sessionSecret);
  }

  // The identity for this request: a trusted proxy header wins, then a password
  // session. Returns null when authentication is on and neither applies.
  function requestUser(req) {
    if (proxyHeaderName) {
      const raw = req.headers[proxyHeaderName.toLowerCase()];
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (typeof value === 'string') {
        const user = value.trim();
        if (user && user.length <= 128) return user;
      }
    }
    if (!authOn) return null;
    return sessionOk(req) ? (authUser || 'user') : null;
  }

  function tokenOk(req) {
    // The UI in the wild sends X-Stop-Token; new JS uses X-Fileserve-Token.
    const given = req.headers['x-fileserve-token'] ?? req.headers['x-stop-token'] ?? '';
    return tokensEqual(given, token);
  }

  function originOk(req) {
    const origin = req.headers.origin;
    if (origin === undefined) return true;
    if (origin === 'null') return false;
    let originHost;
    try { originHost = new URL(String(origin)).host.toLowerCase(); } catch { return false; }
    if (req.headers.host && String(req.headers.host).toLowerCase() === originHost) return true;
    if (publicUrl) {
      try {
        if (new URL(publicUrl).host.toLowerCase() === originHost) return true;
      } catch { /* validated at startup */ }
    }
    return false;
  }

  // Every state-changing endpoint needs the per-run token and, when the browser
  // sends an Origin header, a same-origin one. Login is the sole exception.
  function csrfOk(req) {
    return tokenOk(req) && originOk(req);
  }

  function readBody(req, limit = BODY_LIMIT) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        fn(value);
      };
      req.on('data', (chunk) => {
        if (settled) return;
        size += chunk.length;
        if (size > limit) {
          finish(reject, httpError(413, 'Request body too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => finish(resolve, Buffer.concat(chunks)));
      req.on('error', () => finish(reject, httpError(400, 'Could not read the request body')));
      req.on('aborted', () => finish(reject, httpError(400, 'Request aborted')));
    });
  }

  async function readJSON(req, limit = BODY_LIMIT) {
    const buf = await readBody(req, limit);
    if (!buf.length) return {};
    let data;
    try { data = JSON.parse(buf.toString('utf8')); }
    catch { throw httpError(400, 'Invalid JSON body'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw httpError(400, 'Expected a JSON object');
    }
    return data;
  }

  async function lstatOrNull(target) {
    try { return await fsp.lstat(target); } catch { return null; }
  }

  function relOf(full) {
    return path.relative(root, full).split(path.sep).join('/');
  }

  // A single path segment: no separators, no NUL, no dot segments, <= 255 bytes.
  function validName(name) {
    if (typeof name !== 'string' || !name) return false;
    if (name === '.' || name === '..') return false;
    if (/[/\\\0]/.test(name)) return false;
    if (Buffer.byteLength(name) > 255) return false;
    return true;
  }

  // A slash path below root. Rejects absolute paths, empty/trailing segments,
  // `..`, NUL and over-long names. Returns the cleaned relative path or null.
  function cleanRel(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    if (raw.includes('\0')) return null;
    if (raw.startsWith('/') || raw.startsWith('\\')) return null;
    if (raw.endsWith('/') || raw.endsWith('\\')) return null;
    const segments = raw.split('/');
    if (!segments.every(validName)) return null;
    return segments.join('/');
  }

  // The same but the root folder ("") is allowed: used for `dir` and `dest`.
  function cleanDir(raw) {
    if (raw === undefined || raw === null || raw === '' || raw === '/') return '';
    return cleanRel(raw);
  }

  // Resolve an existing directory path, creating missing segments one by one.
  // Every existing segment is checked to be a real folder (not a symlink), so a
  // link can never be walked through even while creating folders.
  async function ensureDir(relDir) {
    let current = root;
    if (relDir) {
      for (const segment of relDir.split('/')) {
        if (!validName(segment)) throw httpError(400, `Invalid folder name: ${segment}`);
        current = path.join(current, segment);
        const st = await lstatOrNull(current);
        if (st) {
          if (st.isSymbolicLink()) throw httpError(400, 'Symbolic links are never followed');
          if (!st.isDirectory()) throw httpError(409, `${segment} is not a folder`);
        } else {
          try { await fsp.mkdir(current, { mode: 0o755 }); }
          catch (err) {
            if (err.code !== 'EEXIST') {
              throw httpError(500, `Cannot create ${segment}: ${err.code || err.message}`);
            }
            // Something appeared in the meantime: check it instead of trusting it.
            const raced = await lstatOrNull(current);
            if (!raced || raced.isSymbolicLink()) throw httpError(400, 'Symbolic links are never followed');
            if (!raced.isDirectory()) throw httpError(409, `${segment} is not a folder`);
          }
        }
      }
    }
    const real = await fsp.realpath(current);
    if (real !== current) throw httpError(400, 'Symbolic links are never followed');
    return current;
  }

  function splitExt(name) {
    const dot = name.lastIndexOf('.');
    if (dot <= 0) return { stem: name, ext: '' };
    return { stem: name.slice(0, dot), ext: name.slice(dot) };
  }

  // Google Drive style free name: `name.ext`, `name (1).ext`, `name (2).ext`…
  async function uniqueTarget(dirFull, wanted) {
    const { stem, ext } = splitExt(wanted);
    for (let n = 0; n < 10_000; n += 1) {
      const name = n === 0 ? wanted : `${stem} (${n})${ext}`;
      const full = path.join(dirFull, name);
      if (!(await lstatOrNull(full))) return { full, name };
    }
    throw httpError(409, 'Could not find a free name');
  }

  async function existingEntry(raw) {
    if (raw === '' || raw === '/') {
      const st = await statOrNull(root);
      return st ? { full: root, st, rel: '' } : null;
    }
    const rel = cleanRel(raw);
    if (!rel) return null;
    const found = await resolveReal(rel);
    if (!found) return null;
    return { ...found, rel };
  }

  function requireFeature(res, req, name) {
    if (feats[name]) return true;
    fail(res, req, 403, `The "${name}" feature is disabled`);
    return false;
  }

  function requireWrite(req, res, feature, method = 'POST') {
    if (req.method !== method) {
      fail(res, req, 405, `Use ${method}`);
      return false;
    }
    if (!csrfOk(req)) {
      fail(res, req, 403, 'Missing or invalid token');
      return false;
    }
    return requireFeature(res, req, feature);
  }

  // String result for the multi-item endpoints: never leak absolute paths.
  function itemError(raw, message) {
    return { path: typeof raw === 'string' ? raw : '', ok: false, error: message };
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

  function crumbsFor(rel, rootLabel = '/') {
    const out = [{ name: rootLabel, path: '' }];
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
    const entry = {
      name,
      path: rel,
      dir: isDir,
      size: isDir ? null : st.size,
      mtime: st.mtimeMs,
      created: st.birthtimeMs > 0 ? st.birthtimeMs : null,
      kind: isDir ? 'dir' : info.kind,
      mime: isDir ? null : info.mime,
      ext: isDir ? null : info.ext,
      thumb: !isDir && thumbs.supports(info.kind, name),
      view: !isDir && isViewable(info),
      items: null,
    };
    return entry;
  }

  async function dirItems(full, hidden = showHidden) {
    try {
      const dirents = await fsp.readdir(full, { withFileTypes: true });
      return dirents.filter((d) => !d.isSymbolicLink() && !isPartName(d.name)
        && (hidden || !d.name.startsWith('.'))).length;
    } catch {
      return null;
    }
  }

  function brandSummary() {
    return { name: brandName, logo: brandAssets.has('logo'), css: brandAssets.has('css') };
  }

  async function diskInfo() {
    try {
      const info = await fsp.statfs(root);
      const total = Number(info.blocks) * Number(info.bsize);
      const free = Number(info.bavail) * Number(info.bsize);
      if (!Number.isFinite(total) || !Number.isFinite(free)) throw new Error('bad statfs');
      return { free, total, used: Math.max(0, total - free) };
    } catch {
      return { free: null, total: null, used: null };
    }
  }

  // Interrupted resumable uploads leave hidden part files behind. Remove the
  // ones nobody has touched for a day; run once at startup and hourly.
  async function sweepStaleParts() {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let dirents;
      try { dirents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const dirent of dirents) {
        const full = path.join(dir, dirent.name);
        if (dirent.isSymbolicLink()) continue;
        if (dirent.isDirectory()) {
          stack.push(full);
          continue;
        }
        if (!dirent.isFile() || !isPartName(dirent.name)) continue;
        try {
          const st = await fsp.lstat(full);
          if (st.mtimeMs < cutoff) await fsp.unlink(full);
        } catch { /* raced with a finishing upload */ }
      }
    }
  }

  function features(req) {
    const user = req ? requestUser(req) : (authOn ? authUser || null : null);
    return {
      thumbs: thumbsOn,
      stop: feats.stop,
      features: { ...feats },
      auth: authRequired,
      user,
      shareStore: shareStoreKind,
      publicUrl,
      brand: brandSummary(),
      engine: thumbs.engineLabel(),
      version,
      repo: options.repoUrl || null,
      update: options.getUpdate?.() || null,
    };
  }

  // One small adapter so apiList/apiMeta/apiThumb/apiText can serve either the
  // whole root or the inside of a share without a copy of their logic.
  function rootScope() {
    return {
      label: rootName,
      showHidden,
      isRoot: true,
      resolve: (rel) => resolveReal(rel),
      crumbs: (rel) => crumbsFor(rel),
      features: (req) => features(req),
    };
  }

  function shareScope(share, found) {
    const shareDir = found.st.isDirectory();
    const fileOnly = path.basename(found.full);
    const label = path.basename(share.path) || 'Shared item';
    const resolve = shareDir
      ? (rel) => resolveInside(found.full, rel)
      : async (rel) => {
        if (rel !== '' && rel !== fileOnly) return null;
        const st = await statOrNull(found.full);
        return st ? { full: found.full, st } : null;
      };

    return {
      label,
      showHidden: false,
      dir: shareDir,
      resolve,
      crumbs: (rel) => crumbsFor(rel, label),
      features: () => ({ thumbs: thumbsOn, share: true, brand: brandSummary() }),
    };
  }

  // ---------- api handlers ----------

  async function apiList(res, req, url, scope = rootScope()) {
    const rel = relParam(url);
    const found = await scope.resolve(rel);
    if (!found || !found.st.isDirectory()) return fail(res, req, 404, 'Folder not found');
    const { full } = found;

    let dirents = [];
    try { dirents = await fsp.readdir(full, { withFileTypes: true }); }
    catch { return fail(res, req, 403, 'Cannot read folder'); }

    // Filter and order by name before touching any inode, so a page of a huge
    // folder only costs the stats of that page.
    const visible = dirents
      .filter((d) => !d.isSymbolicLink() && !isPartName(d.name)
        && (scope.showHidden || !d.name.startsWith('.')))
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
      if (entry.dir) entry.items = await dirItems(childFull, scope.showHidden);
      return entry;
    }))).filter(Boolean);

    const next = offset + slice.length;
    const featureData = scope.features(req);
    if (scope.isRoot && rel === '') featureData.disk = await diskInfo();
    sendJSON(res, req, 200, {
      path: rel,
      parent: rel ? rel.split('/').slice(0, -1).join('/') : null,
      crumbs: scope.crumbs(rel),
      entries,
      offset,
      total,
      nextOffset: next < total ? next : null,
      totals: { items: total, dirs: dirCount, files: total - dirCount },
      root: { name: scope.label, path: '' },
      features: featureData,
    });
  }

  async function apiMeta(res, req, url, scope = rootScope()) {
    const found = await scope.resolve(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const { full } = found;
    const info = lookup(path.basename(full));
    if (!['image', 'video', 'audio', 'pdf'].includes(info.kind)) return sendJSON(res, req, 200, {});
    const meta = await thumbs.meta(full, info.kind, path.basename(full));
    sendJSON(res, req, 200, meta || {});
  }

  async function apiThumb(res, req, url, scope = rootScope()) {
    if (!thumbsOn) return fail(res, req, 404, 'Thumbnails are disabled');
    const found = await scope.resolve(relParam(url));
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

  async function apiText(res, req, url, scope = rootScope()) {
    const found = await scope.resolve(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const { full, st } = found;

    const info = lookup(path.basename(full));
    if (!isTextual(info)) return fail(res, req, 415, 'Not a text file');

    const fullRead = ['1', 'true', 'yes'].includes(String(url.searchParams.get('full') || '').toLowerCase());
    const limit = fullRead ? EDIT_MAX_BYTES : TEXT_LIMIT;
    const requested = Number(url.searchParams.get('max')) || limit;
    const max = Math.min(requested, limit);
    const length = Math.min(st.size, max);
    const handle = await fsp.open(full, 'r');
    try {
      const buf = Buffer.alloc(length);
      await handle.read(buf, 0, length, 0);
      const text = buf.toString('utf8').replace(/^\uFEFF/, '');
      send(res, req, 200, text, 'text/plain; charset=utf-8', {
        'Cache-Control': 'no-store',
        'X-Truncated': String(st.size > length),
        'X-Size': String(st.size),
        'X-Mtime': String(st.mtimeMs),
      });
    } finally {
      await handle.close();
    }
  }

  const SUBTITLE_LANGS = {
    en: 'English', eng: 'English',
    fr: 'Français', fre: 'Français', fra: 'Français',
    es: 'Español', spa: 'Español',
    de: 'Deutsch', ger: 'Deutsch', deu: 'Deutsch',
    it: 'Italiano', ita: 'Italiano',
    pt: 'Português', por: 'Português',
    nl: 'Nederlands', dut: 'Nederlands', nld: 'Nederlands',
    ar: 'العربية', ara: 'العربية',
    ru: 'Русский', rus: 'Русский',
    tr: 'Türkçe', tur: 'Türkçe',
    pl: 'Polski', pol: 'Polski',
    ja: '日本語', jpn: '日本語',
    ko: '한국어', kor: '한국어',
    zh: '中文', chi: '中文', zho: '中文',
    sv: 'Svenska', swe: 'Svenska',
    no: 'Norsk', nor: 'Norsk',
    da: 'Dansk', dan: 'Dansk',
    fi: 'Suomi', fin: 'Suomi',
    cs: 'Čeština', ces: 'Čeština', cze: 'Čeština',
    el: 'Ελληνικά', gre: 'Ελληνικά', ell: 'Ελληνικά',
    he: 'עברית', heb: 'עברית',
    hi: 'हिन्दी', hin: 'हिन्दी',
    id: 'Bahasa Indonesia', ind: 'Bahasa Indonesia',
    uk: 'Українська', ukr: 'Українська',
  };

  function subtitleLabel(lang) {
    if (!lang) return 'Subtitles';
    return SUBTITLE_LANGS[lang.toLowerCase()] || lang.toUpperCase();
  }

  async function apiSubs(res, req, url, scope = rootScope()) {
    const rel = relParam(url);
    const found = await scope.resolve(rel);
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');

    const dirRel = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    const baseName = path.basename(found.full).replace(/\.[^.]+$/, '');
    let dirents;
    try { dirents = await fsp.readdir(path.dirname(found.full), { withFileTypes: true }); }
    catch { return fail(res, req, 500, 'Cannot read the folder'); }

    const subtitles = [];
    for (const dirent of dirents) {
      if (dirent.isSymbolicLink() || !dirent.isFile() || isPartName(dirent.name)) continue;
      const match = /^(.*)\.(srt|vtt)$/i.exec(dirent.name);
      if (!match) continue;
      const stem = match[1];
      let lang;
      if (stem === baseName) lang = '';
      else if (stem.startsWith(`${baseName}.`)) lang = stem.slice(baseName.length + 1);
      else continue;

      const childRel = dirRel ? `${dirRel}/${dirent.name}` : dirent.name;
      const resolved = await scope.resolve(childRel);
      if (!resolved || !resolved.st.isFile()) continue;
      subtitles.push({ path: childRel, label: subtitleLabel(lang), lang });
    }

    subtitles.sort((a, b) => (a.lang === '' ? -1 : b.lang === '' ? 1 : a.lang.localeCompare(b.lang)));
    return sendJSON(res, req, 200, { ok: true, subtitles });
  }

  async function apiVtt(res, req, url, scope = rootScope()) {
    const found = await scope.resolve(relParam(url));
    if (!found || !found.st.isFile()) return fail(res, req, 404, 'File not found');
    const ext = path.extname(found.full).toLowerCase();
    if (ext !== '.vtt' && ext !== '.srt') return fail(res, req, 415, 'Not a subtitle file');
    if (found.st.size > EDIT_MAX_BYTES) return fail(res, req, 413, 'Subtitle file is too large');

    let text;
    try { text = await fsp.readFile(found.full, 'utf8'); }
    catch { return fail(res, req, 500, 'Cannot read the subtitle file'); }
    text = text.replace(/^\uFEFF/, '');
    if (ext === '.srt') {
      const converted = text
        .replace(/\r\n?/g, '\n')
        .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      text = `WEBVTT\n\n${converted}`;
    }

    return send(res, req, 200, text, 'text/vtt; charset=utf-8', {
      'Cache-Control': 'no-store',
    });
  }

  // ---------- zip downloads ----------

  function zipPaths(url, body) {
    const raw = [];
    if (body && Array.isArray(body.paths)) raw.push(...body.paths);
    else {
      raw.push(...url.searchParams.getAll('paths'));
      const single = url.searchParams.get('path');
      if (single !== null) raw.push(single);
    }
    if (!raw.length) return [''];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const rel = item.replace(/[/\\]+$/, '');
      if (seen.has(rel)) continue;
      seen.add(rel);
      out.push(rel);
    }
    return out;
  }

  async function walkZip(dir, prefix, out, seen, hidden) {
    let dirents;
    try { dirents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const dirent of dirents) {
      if (dirent.isSymbolicLink() || isPartName(dirent.name)) continue;
      if (!hidden && dirent.name.startsWith('.')) continue;
      const name = prefix ? `${prefix}/${dirent.name}` : dirent.name;
      const full = path.join(dir, dirent.name);
      if (dirent.isDirectory()) {
        const dirName = `${name}/`;
        if (!seen.has(dirName)) {
          seen.add(dirName);
          out.push({ dir: true, name: dirName });
        }
        await walkZip(full, name, out, seen, hidden);
      } else if (dirent.isFile()) {
        if (seen.has(name)) continue;
        let st;
        try { st = await fsp.lstat(full); } catch { continue; }
        if (st.isSymbolicLink() || !st.isFile()) continue;
        seen.add(name);
        out.push({ dir: false, name, full, size: st.size, mtime: st.mtimeMs });
      }
    }
  }

  async function apiZip(res, req, url, scope = rootScope(), body = null) {
    const paths = zipPaths(url, body);
    const requested = [];
    for (const rel of paths) {
      if (rel.startsWith('/') || rel.startsWith('\\') || rel.includes('\0')) {
        return fail(res, req, 404, 'File or folder not found');
      }
      const found = await scope.resolve(rel);
      if (!found) return fail(res, req, 404, 'File or folder not found');
      requested.push({ rel, found });
    }
    if (!requested.length) return fail(res, req, 400, 'Nothing to download');

    const entries = [];
    const seen = new Set();
    for (const { found } of requested) {
      const name = path.basename(found.full) || scope.label || 'download';
      if (found.st.isDirectory()) {
        const dirName = `${name}/`;
        if (!seen.has(dirName)) {
          seen.add(dirName);
          entries.push({ dir: true, name: dirName });
        }
        await walkZip(found.full, name, entries, seen, scope.showHidden);
      } else if (found.st.isFile()) {
        if (seen.has(name)) continue;
        seen.add(name);
        entries.push({ dir: false, name, full: found.full, size: found.st.size, mtime: found.st.mtimeMs });
      }
    }
    if (!entries.length) return fail(res, req, 404, 'Nothing to download');

    const singleFolder = requested.length === 1 && requested[0].found.st.isDirectory();
    const fileName = singleFolder
      ? `${path.basename(requested[0].found.full)}.zip`
      : `${scope.label || rootName}-${requested.length}-items.zip`;

    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': contentDisposition(fileName),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });

    const writer = new ZipWriter(responseWriter(res));
    try {
      for (const entry of entries) {
        if (res.destroyed) break;
        if (entry.dir) await writer.addDirectory(entry.name);
        else await writer.addFile({
          name: entry.name,
          file: entry.full,
          size: entry.size,
          mtime: entry.mtime,
          method: methodFor(entry.name),
        });
      }
      if (!res.destroyed) {
        await writer.finalize();
        res.end();
      }
    } catch {
      if (!res.destroyed) res.destroy();
    }
    return undefined;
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
        if (isPartName(dirent.name)) continue;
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
      features: features(req),
    });
  }

  // Delete everything inside the served folder, keeping the folder itself.
  // fs.rm removes a symlink as a link and never follows it out of the root.
  async function apiWipe(res, req) {
    if (req.method !== 'POST') return fail(res, req, 405, 'Use POST');
    if (!requireFeature(res, req, 'wipe')) return undefined;
    if (!csrfOk(req)) return fail(res, req, 403, 'Missing or invalid token');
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
    if (!requireFeature(res, req, 'stop')) return undefined;
    if (!csrfOk(req)) return fail(res, req, 403, 'Missing or invalid stop token');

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

  // ---------- login ----------

  function safeNext(raw) {
    if (typeof raw !== 'string' || !raw) return '/';
    if (!raw.startsWith('/') || raw.startsWith('//')) return '/';
    if (raw.includes('\\') || /[\u0000-\u001f]/.test(raw)) return '/';
    return raw;
  }

  function loginPage(res, req, url) {
    const brandTitle = brandName || 'fileserve';
    const brandCss = brandAssets.has('css') ? '<link rel="stylesheet" href="/_app/brand/custom.css">' : '';
    const brandLogoSrc = brandAssets.has('logo') ? '/_app/brand/logo' : '/_app/favicon.svg';

    if (!authOn) {
      if (!authRequired || requestUser(req)) {
        res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
        return res.end();
      }
      const body = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · ${escapeHtml(brandTitle)}</title>
<link rel="icon" href="/_app/favicon.svg">${brandCss}
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d12;color:#e8ecf6;font:15px/1.6 system-ui,sans-serif;padding:24px}
.card{max-width:380px;background:#151a24;border:1px solid #232a38;border-radius:20px;padding:28px;text-align:center}
img{width:36px;height:36px;margin-bottom:12px}h1{font-size:20px;margin:0 0 6px}p{color:#8e97ac;margin:0}</style></head>
<body><main class="card"><img src="${brandLogoSrc}" alt=""><h1>${escapeHtml(brandTitle)}</h1>
<p>This server is protected by your proxy. Sign in there and come back.</p></main></body></html>`;
      res.writeHead(401, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    const next = safeNext(url.searchParams.get('next') || '/');
    const userField = authUser
      ? `<label class="field"><span>Username</span><input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>`
      : '';
    const firstId = authUser ? 'username' : 'password';
    const body = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · ${escapeHtml(brandTitle)}</title>
<link rel="icon" href="/_app/favicon.svg">${brandCss}
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(1200px 700px at 20% 0%,#1b2337 0%,#0b0d12 55%);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#e8ecf6;padding:24px}
.card{width:100%;max-width:360px;background:#151a24;border:1px solid #232a38;border-radius:20px;padding:28px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
.badge{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:#1d2534;border:1px solid #2a3346;margin-bottom:18px}
h1{font-size:20px;margin:0 0 4px;font-weight:600}
.sub{margin:0 0 22px;color:#8e97ac;font-size:13px}
.field{display:block;margin-bottom:14px}
.field span{display:block;font-size:12px;color:#8e97ac;margin-bottom:6px}
input{width:100%;height:44px;border-radius:12px;border:1px solid #2a3346;background:#0e121a;color:#e8ecf6;padding:0 14px;font:inherit;outline:none}
input:focus{border-color:#7c9cff;box-shadow:0 0 0 3px rgba(124,156,255,.18)}
button{width:100%;height:44px;margin-top:6px;border:0;border-radius:12px;background:#7c9cff;color:#0b0d12;font:600 15px/1 system-ui,sans-serif;cursor:pointer}
button:disabled{opacity:.6;cursor:default}
.err{min-height:18px;margin:12px 0 0;color:#ff8f8f;font-size:13px}
.hint{margin:18px 0 0;color:#5f6a80;font-size:12px;text-align:center}
</style></head>
<body>
<main class="card">
<div class="badge"><img src="${brandLogoSrc}" width="24" height="24" alt=""></div>
<h1>${escapeHtml(brandTitle)}</h1>
<p class="sub">${escapeHtml(rootName)} is protected. Sign in to continue.</p>
<form id="login" novalidate>
${userField}
<label class="field"><span>Password</span><input id="password" name="password" type="password" autocomplete="current-password" required></label>
<button id="go" type="submit">Sign in</button>
<p class="err" id="err" role="alert"></p>
</form>
<p class="hint">One session lasts 30 days on this device.</p>
</main>
<script>
const NEXT = ${JSON.stringify(next).replace(/</g, '\\u003c')};
const WITH_USER = ${authUser ? 'true' : 'false'};
const form = document.getElementById('login');
const err = document.getElementById('err');
const go = document.getElementById('go');
const first = document.getElementById(${JSON.stringify(firstId)});
if (first) first.focus();
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  err.textContent = '';
  go.disabled = true;
  const body = { password: document.getElementById('password').value };
  if (WITH_USER) body.username = document.getElementById('username').value;
  try {
    const res = await fetch('/_api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) { location.replace(NEXT); return; }
    const data = await res.json().catch(() => ({}));
    err.textContent = res.status === 429
      ? 'Too many attempts. Wait a moment and try again.'
      : (data.error || 'Sign in failed');
  } catch {
    err.textContent = 'Could not reach the server';
  }
  go.disabled = false;
});
</script>
</body></html>`;
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  async function apiLogin(res, req) {
    if (req.method !== 'POST') return fail(res, req, 405, 'Use POST');
    if (!authOn) return fail(res, req, 400, 'Login is not enabled');

    const ip = clientIP(req);
    const locked = throttle.check(ip);
    if (locked) {
      return sendJSON(res, req, 429, { error: 'Too many attempts. Try again shortly.' }, {
        'Retry-After': String(Math.max(1, Math.ceil(locked / 1000))),
      });
    }

    let body;
    try { body = await readJSON(req, 8 * 1024); }
    catch (err) { return fail(res, req, err.status || 400, err.message); }

    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    let ok = false;
    if (password && (!authUser || tokensEqual(username, authUser))) {
      ok = await verifyPassword(password, auth.passwordHash);
    }

    if (!ok) {
      throttle.fail(ip);
      return fail(res, req, 401, 'Wrong username or password');
    }

    throttle.success(ip);
    const { value, expires } = createSession(sessionSecret);
    const maxAge = Math.max(0, Math.floor((expires - Date.now()) / 1000));
    sendJSON(res, req, 200, { ok: true }, { 'Set-Cookie': cookieString(req, value, maxAge) });
  }

  function apiLogout(res, req) {
    if (req.method !== 'POST') return fail(res, req, 405, 'Use POST');
    if (!csrfOk(req)) return fail(res, req, 403, 'Missing or invalid token');
    sendJSON(res, req, 200, { ok: true }, { 'Set-Cookie': cookieString(req, '', 0) });
  }

  // ---------- public share links ----------

  function sharePage(req, res, status, data) {
    const json = JSON.stringify(data).replace(/</g, '\\u003c');
    const body = shareTemplate.replaceAll('__SHARE_DATA__', json);
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function shareGonePage(res, req, status) {
    return sharePage(req, res, status, { state: 'gone', id: '', name: '', dir: false });
  }

  function shareFail(res, req, status, message, extra = {}) {
    return sendJSON(res, req, status, { error: message }, extra);
  }

  function shareOrigin(req) {
    if (publicUrl) return publicUrl;
    const host = req.headers.host ? String(req.headers.host) : '';
    if (!host) return '';
    return `${requestSecure(req) ? 'https' : 'http'}://${host}`;
  }

  function shareUrlFor(req, id) {
    return `${shareOrigin(req)}/s/${id}`;
  }

  function expiryToMs(value) {
    if (typeof value !== 'string' || !(value in SHARE_EXPIRIES)) return undefined;
    const ms = SHARE_EXPIRIES[value];
    return ms === null ? null : Date.now() + ms;
  }

  async function loadShare(id) {
    const store = await getShareStore();
    const share = store.get(id);
    if (!share) return { state: 'missing' };
    // Expired links answer 410 until the store sweeps them; we do not delete on
    // read so a second visit still says "gone" instead of "not found".
    if (share.expiresAt !== null && share.expiresAt <= Date.now()) return { state: 'expired' };
    const found = await resolveReal(share.path);
    if (!found) return { state: 'missing', share };
    return { state: 'ok', share, found };
  }

  async function unlockShare(req, res, url, share) {
    if (!share.passwordHash) return shareFail(res, req, 400, 'This link has no password');

    const ip = clientIP(req);
    const locked = shareThrottle.check(ip);
    if (locked) {
      return shareFail(res, req, 429, 'Too many attempts. Try again shortly.', {
        'Retry-After': String(Math.max(1, Math.ceil(locked / 1000))),
      });
    }

    let body;
    try { body = await readJSON(req, 8 * 1024); }
    catch (err) { return shareFail(res, req, err.status || 400, err.message); }

    const password = typeof body.password === 'string' ? body.password : '';
    let ok = false;
    if (password) ok = await verifyPassword(password, share.passwordHash);

    if (!ok) {
      shareThrottle.fail(ip);
      return shareFail(res, req, 401, 'Wrong password');
    }
    shareThrottle.success(ip);

    const now = Date.now();
    const until = Math.min(share.expiresAt ?? Infinity, now + 24 * 60 * 60 * 1000);
    const maxAge = Math.max(1, Math.floor((until - now) / 1000));
    return sendJSON(res, req, 200, { ok: true }, {
      'Set-Cookie': shareCookieString(req, share.id, maxAge),
    });
  }

  async function handleShare(req, res, url) {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');

    let pathname;
    try { pathname = decodeURIComponent(url.pathname); }
    catch { return shareGonePage(res, req, 404); }

    const rest = pathname.slice('/s/'.length);
    const [id, ...tailParts] = rest.split('/');
    const tail = tailParts.join('/');

    if (!/^[A-Za-z0-9_-]{10,64}$/.test(id)) return shareGonePage(res, req, 404);

    const loaded = await loadShare(id);
    if (loaded.state === 'expired') return shareGonePage(res, req, 410);
    if (loaded.state !== 'ok') return shareGonePage(res, req, 404);
    const { share, found } = loaded;
    const label = path.basename(share.path) || 'Shared item';

    if (tail === '_unlock') {
      if (req.method !== 'POST') return shareFail(res, req, 405, 'Use POST');
      return unlockShare(req, res, url, share);
    }

    if (share.passwordHash && !shareUnlocked(req, id)) {
      if (tail === '') {
        if (req.method !== 'GET' && req.method !== 'HEAD') return shareFail(res, req, 405, 'Method not allowed');
        return sharePage(req, res, 200, {
          state: 'locked',
          id,
          name: label,
          dir: found.st.isDirectory(),
          expiresAt: share.expiresAt,
          brand: brandSummary(),
        });
      }
      return shareFail(res, req, 401, 'This link is password protected');
    }

    if (tail === '') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return shareFail(res, req, 405, 'Method not allowed');
      const isDir = found.st.isDirectory();
      return sharePage(req, res, 200, {
        state: 'ok',
        id,
        name: label,
        dir: isDir,
        kind: isDir ? null : lookup(label).kind,
        expiresAt: share.expiresAt,
        brand: brandSummary(),
      });
    }

    if (tail.startsWith('_api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return shareFail(res, req, 405, 'Method not allowed');
      const route = tail.slice('_api/'.length);
      const rawPath = url.searchParams.get('path');
      if (rawPath !== null && (rawPath.startsWith('/') || rawPath.startsWith('\\') || rawPath.includes('\0'))) {
        return shareFail(res, req, 404, 'File not found');
      }

      const scope = shareScope(share, found);
      if (!scope.dir && route === 'list') return shareFail(res, req, 404, 'Folder not found');

      switch (route) {
        case 'list':
          return await apiList(res, req, url, scope);
        case 'thumb':
          return await apiThumb(res, req, url, scope);
        case 'meta':
          return await apiMeta(res, req, url, scope);
        case 'text':
          return await apiText(res, req, url, scope);
        case 'subs':
          return await apiSubs(res, req, url, scope);
        case 'vtt':
          return await apiVtt(res, req, url, scope);
        default:
          return shareFail(res, req, 404, 'Unknown share endpoint');
      }
    }

    if (tail === 'zip') {
      if (req.method !== 'GET') return shareFail(res, req, 405, 'Use GET');
      return apiZip(res, req, url, shareScope(share, found));
    }

    if (tail === 'f' || tail.startsWith('f/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return shareFail(res, req, 405, 'Method not allowed');
      const rel = tail === 'f' ? '' : tail.slice(2);
      const scope = shareScope(share, found);
      const target = await scope.resolve(rel);
      if (!target || !target.st.isFile()) return shareGonePage(res, req, 404);
      const download = ['1', 'true', 'yes'].includes(String(url.searchParams.get('download') || '').toLowerCase());
      return serveFile(req, res, target.full, download, (r, q) => shareGonePage(r, q, 404));
    }

    return shareGonePage(res, req, 404);
  }

  async function apiShareCreate(res, req) {
    if (!requireWrite(req, res, 'share')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }

    const rel = cleanRel(body.path);
    if (!rel) return fail(res, req, 400, 'Invalid path');
    const found = await resolveReal(rel);
    if (!found) return fail(res, req, 404, 'File or folder not found');
    if (found.full === root) return fail(res, req, 403, 'The root folder cannot be shared');

    const expiry = body.expiry === undefined || body.expiry === null || body.expiry === ''
      ? (sharesConfig.defaultExpiry || '72h')
      : body.expiry;
    if (typeof expiry !== 'string' || !(expiry in SHARE_EXPIRIES)) {
      return fail(res, req, 400, `expiry must be one of ${Object.keys(SHARE_EXPIRIES).join(', ')}`);
    }
    const expiresAt = expiryToMs(expiry);

    let passwordHash = null;
    if (body.password !== undefined && body.password !== null && body.password !== '') {
      if (typeof body.password !== 'string' || body.password.length > 1024) {
        return fail(res, req, 400, 'Password must be a string of at most 1024 characters');
      }
      passwordHash = await hashPassword(body.password);
    }

    const store = await getShareStore();
    const share = store.create({
      path: rel,
      dir: found.st.isDirectory(),
      expiresAt,
      passwordHash,
      createdAt: Date.now(),
    });

    return sendJSON(res, req, 201, {
      ok: true,
      id: share.id,
      url: shareUrlFor(req, share.id),
      expiresAt: share.expiresAt,
    });
  }

  async function apiSharesList(res, req) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
    if (!requireFeature(res, req, 'share')) return undefined;
    const store = await getShareStore();
    store.sweep?.();
    const shares = store.list().map((share) => ({
      id: share.id,
      path: share.path,
      dir: share.dir,
      createdAt: share.createdAt,
      expiresAt: share.expiresAt,
      hasPassword: Boolean(share.passwordHash),
    }));
    return sendJSON(res, req, 200, { ok: true, shares });
  }

  async function apiShareRevoke(res, req) {
    if (!requireWrite(req, res, 'share')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }
    if (typeof body.id !== 'string' || !/^[A-Za-z0-9_-]{10,64}$/.test(body.id)) {
      return fail(res, req, 400, 'Invalid share id');
    }
    const store = await getShareStore();
    if (!store.revoke(body.id)) return fail(res, req, 404, 'Share not found');
    return sendJSON(res, req, 200, { ok: true });
  }

  // ---------- write API ----------

  async function apiMkdir(res, req) {
    if (!requireWrite(req, res, 'mkdir')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }

    const dir = cleanDir(body.dir);
    if (dir === null) return fail(res, req, 400, 'Invalid folder path');
    if (!validName(body.name)) return fail(res, req, 400, 'Invalid folder name');

    try {
      const dirFull = await ensureDir(dir);
      const target = path.join(dirFull, body.name);
      if (await lstatOrNull(target)) return fail(res, req, 409, 'A file or folder with that name already exists');
      await fsp.mkdir(target);
      return sendJSON(res, req, 201, { ok: true, path: relOf(target), name: body.name });
    } catch (err) {
      return fail(res, req, err.status || 500, err.message || 'Could not create the folder');
    }
  }

  async function apiRename(res, req) {
    if (!requireWrite(req, res, 'rename')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }

    if (!validName(body.name)) return fail(res, req, 400, 'Invalid name');
    const found = await existingEntry(body.path);
    if (!found) return fail(res, req, 404, 'File or folder not found');
    if (found.full === root) return fail(res, req, 403, 'The root folder cannot be renamed');

    const target = path.join(path.dirname(found.full), body.name);
    if (await lstatOrNull(target)) return fail(res, req, 409, 'A file or folder with that name already exists');
    try {
      await fsp.rename(found.full, target);
      return sendJSON(res, req, 200, { ok: true, path: relOf(target), name: body.name });
    } catch (err) {
      return fail(res, req, 500, err.code || err.message);
    }
  }

  async function apiCopy(res, req) {
    if (!requireWrite(req, res, 'copy')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }

    if (!Array.isArray(body.paths) || !body.paths.length) {
      return fail(res, req, 400, 'paths must be a non-empty array');
    }
    const paths = body.paths.slice(0, 500);
    const results = [];

    for (const raw of paths) {
      const found = await existingEntry(raw);
      if (!found) { results.push(itemError(raw, 'File or folder not found')); continue; }
      if (found.full === root) { results.push(itemError(raw, 'The root folder cannot be copied')); continue; }

      const dirFull = path.dirname(found.full);
      const original = path.basename(found.full);
      const { stem, ext } = splitExt(original);
      try {
        const { full: target, name } = await uniqueTarget(dirFull, `Copy of ${stem}${ext}`);
        await fsp.cp(found.full, target, {
          recursive: true,
          errorOnExist: true,
          force: false,
          verbatimSymlinks: true,
        });
        results.push({ path: relOf(target), ok: true, name });
      } catch (err) {
        results.push(itemError(raw, err.code || err.message));
      }
    }

    return sendJSON(res, req, 200, { ok: results.every((item) => item.ok), results });
  }

  async function apiMove(res, req) {
    if (!requireWrite(req, res, 'move')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }

    if (!Array.isArray(body.paths) || !body.paths.length) {
      return fail(res, req, 400, 'paths must be a non-empty array');
    }
    const destRel = cleanDir(body.dest);
    if (destRel === null) return fail(res, req, 400, 'Invalid destination');
    const dest = await resolveReal(destRel);
    if (!dest || !dest.st.isDirectory()) return fail(res, req, 404, 'Destination folder not found');

    const paths = body.paths.slice(0, 500);
    const results = [];

    for (const raw of paths) {
      const found = await existingEntry(raw);
      if (!found) { results.push(itemError(raw, 'File or folder not found')); continue; }
      if (found.full === root) { results.push(itemError(raw, 'The root folder cannot be moved')); continue; }
      if (dest.full === found.full) { results.push(itemError(raw, 'Source and destination are the same')); continue; }
      if (dest.full.startsWith(found.full + path.sep)) {
        results.push(itemError(raw, 'A folder cannot be moved into itself'));
        continue;
      }

      const target = path.join(dest.full, path.basename(found.full));
      if (await lstatOrNull(target)) {
        results.push(itemError(raw, 'A file or folder with that name already exists in the destination'));
        continue;
      }
      try {
        await fsp.rename(found.full, target);
        results.push({ path: relOf(target), ok: true });
      } catch (err) {
        results.push(itemError(raw, err.code || err.message));
      }
    }

    return sendJSON(res, req, 200, { ok: results.every((item) => item.ok), results });
  }

  async function apiDelete(res, req) {
    if (!requireWrite(req, res, 'delete')) return undefined;
    let body;
    try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }

    if (!Array.isArray(body.paths) || !body.paths.length) {
      return fail(res, req, 400, 'paths must be a non-empty array');
    }
    const paths = body.paths.slice(0, 500);
    const results = [];

    for (const raw of paths) {
      const found = await existingEntry(raw);
      if (!found) { results.push(itemError(raw, 'File or folder not found')); continue; }
      if (found.full === root) { results.push(itemError(raw, 'The root folder cannot be deleted')); continue; }
      try {
        await fsp.rm(found.full, { recursive: true, force: false });
        results.push({ path: found.rel, ok: true });
      } catch (err) {
        results.push(itemError(raw, err.code || err.message));
      }
    }

    return sendJSON(res, req, 200, { ok: results.every((item) => item.ok), results });
  }

  async function writeAtomicText(target, content, mode, exactMode = false) {
    const dir = path.dirname(target);
    const base = path.basename(target);
    let tmp = path.join(dir, `.${base}${PART_SUFFIX}`);
    if (await lstatOrNull(tmp)) {
      tmp = path.join(dir, `.${base}.${crypto.randomBytes(4).toString('hex')}${PART_SUFFIX}`);
    }
    try {
      await fsp.writeFile(tmp, content, { mode, flag: 'wx' });
      // Existing files keep their exact mode; new files respect the umask.
      if (exactMode) await fsp.chmod(tmp, mode);
      await fsp.rename(tmp, target);
    } catch (err) {
      try { await fsp.unlink(tmp); } catch { /* already gone */ }
      throw err;
    }
  }

  async function apiSave(res, req) {
    if (!requireWrite(req, res, 'edit')) return undefined;
    let body;
    try { body = await readJSON(req, EDIT_MAX_BYTES * 2 + BODY_LIMIT); }
    catch (err) { return fail(res, req, err.status || 400, err.message); }

    if (typeof body.content !== 'string') return fail(res, req, 400, 'content must be a string');
    const bytes = Buffer.byteLength(body.content);
    if (bytes > EDIT_MAX_BYTES) {
      return fail(res, req, 413, `File is larger than ${EDIT_MAX_BYTES} bytes`);
    }

    const create = body.create === true;
    const rel = cleanRel(body.path);
    if (!rel) return fail(res, req, 400, 'Invalid path');

    let target = null;
    let previous = null;
    let name = path.basename(rel);

    if (!create) {
      previous = await existingEntry(rel);
      if (!previous || !previous.st.isFile()) return fail(res, req, 404, 'File not found');
      const info = lookup(path.basename(previous.full));
      if (!isTextual(info)) return fail(res, req, 415, 'This file is not text; it cannot be edited');
      const current = Math.round(previous.st.mtimeMs);
      const given = Number(body.mtime);
      if (!Number.isFinite(given) || Math.round(given) !== current) {
        return sendJSON(res, req, 409, {
          error: 'The file changed on disk since it was opened',
          mtime: previous.st.mtimeMs,
        });
      }
      target = previous.full;
      name = path.basename(target);
    } else {
      const info = lookup(path.basename(rel));
      if (!isTextual(info)) return fail(res, req, 415, 'Only text files can be created here');
      const segments = rel.split('/');
      const base = segments.pop();
      const dirRel = segments.join('/');
      let dirFull;
      try { dirFull = await ensureDir(dirRel); }
      catch (err) { return fail(res, req, err.status || 500, err.message); }
      const unique = await uniqueTarget(dirFull, base);
      target = unique.full;
      name = unique.name;
    }

    const mode = previous ? (previous.st.mode & 0o777) : 0o644;
    try {
      await writeAtomicText(target, body.content, mode, Boolean(previous));
    } catch (err) {
      return fail(res, req, 500, err.code || err.message || 'Could not save the file');
    }

    const st = await statOrNull(target);
    return sendJSON(res, req, previous ? 200 : 201, {
      ok: true,
      path: relOf(target),
      name,
      size: st ? st.size : bytes,
      mtime: st ? st.mtimeMs : Date.now(),
      created: !previous,
    });
  }

  function chunkPartPath(dirFull, base, total) {
    const wanted = `.${base}.${total}${PART_SUFFIX}`;
    if (Buffer.byteLength(wanted) <= 240) return path.join(dirFull, wanted);
    const hash = crypto.createHash('sha1').update(`${base}\0${total}`).digest('hex').slice(0, 24);
    return path.join(dirFull, `.chunk-${hash}${PART_SUFFIX}`);
  }

  async function finishUpload(res, req, dirFull, base, partPath, size) {
    let target;
    try {
      target = await uniqueTarget(dirFull, base);
      await fsp.rename(partPath, target.full);
    } catch (err) {
      try { await fsp.unlink(partPath); } catch { /* already gone */ }
      return fail(res, req, err.status || 500, err.message || 'Could not store the upload');
    }
    return sendJSON(res, req, 201, {
      ok: true,
      path: relOf(target.full),
      name: target.name,
      size,
    });
  }

  async function apiUpload(res, req, url) {
    if (req.method !== 'PUT' && req.method !== 'HEAD') return fail(res, req, 405, 'Use PUT');
    if (!requireFeature(res, req, 'upload')) return undefined;
    if (!csrfOk(req)) return fail(res, req, 403, 'Missing or invalid token');

    const rel = cleanRel(url.searchParams.get('path'));
    if (!rel) return fail(res, req, 400, 'Invalid upload path');
    const segments = rel.split('/');
    const base = segments.pop();
    const dirRel = segments.join('/');

    const totalRaw = url.searchParams.get('total');
    const chunked = totalRaw !== null;
    let total = null;
    if (chunked) {
      total = Number(totalRaw);
      if (!Number.isInteger(total) || total <= 0) return fail(res, req, 400, 'total must be a positive number of bytes');
      if (maxUpload && total > maxUpload) return fail(res, req, 413, `Upload is larger than ${maxUpload} bytes`);
    }

    let dirFull;
    try { dirFull = await ensureDir(dirRel); }
    catch (err) { return fail(res, req, err.status || 500, err.message); }

    if (chunked) {
      const partPath = chunkPartPath(dirFull, base, total);
      const currentPart = await lstatOrNull(partPath);
      const current = currentPart ? currentPart.size : 0;

      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Length': 0,
          'Cache-Control': 'no-store',
          'Upload-Offset': String(current),
          'Upload-Total': String(total),
        });
        return res.end();
      }

      const offsetRaw = url.searchParams.get('offset');
      const offset = offsetRaw === null ? 0 : Number(offsetRaw);
      if (!Number.isInteger(offset) || offset < 0) return fail(res, req, 400, 'offset must be a non-negative number of bytes');
      if (offset !== current) {
        return sendJSON(res, req, 409, {
          error: 'Upload offset does not match the part on disk',
          size: current,
          offset: current,
        }, { 'Upload-Offset': String(current) });
      }

      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > CHUNK_MAX_BYTES) {
        return fail(res, req, 413, `A chunk may be at most ${CHUNK_MAX_BYTES} bytes`);
      }
      if (Number.isFinite(declared) && offset + declared > total) {
        return fail(res, req, 413, 'Chunk is larger than the remaining upload');
      }

      let size = 0;
      let aborted = false;
      req.on('aborted', () => { aborted = true; });
      const counter = new Transform({
        transform(chunk, encoding, callback) {
          size += chunk.length;
          if (size > CHUNK_MAX_BYTES) {
            callback(httpError(413, `A chunk may be at most ${CHUNK_MAX_BYTES} bytes`));
            return;
          }
          if (offset + size > total) {
            callback(httpError(413, 'Chunk is larger than the remaining upload'));
            return;
          }
          callback(null, chunk);
        },
      });

      const out = fs.createWriteStream(partPath, { flags: 'a', mode: 0o600 });
      try {
        await pipeline(req, counter, out);
      } catch (err) {
        try {
          const st = await lstatOrNull(partPath);
          if (st && st.size > total) await fsp.truncate(partPath, total);
        } catch { /* keep what we can resume */ }
        if (res.writableEnded || res.destroyed) return undefined;
        if (err.status === 413) return fail(res, req, 413, err.message);
        if (aborted) return undefined;
        return fail(res, req, 400, 'Upload failed');
      }

      const received = offset + size;
      if (received === total) return finishUpload(res, req, dirFull, base, partPath, total);
      return sendJSON(res, req, 200, {
        ok: true,
        partial: true,
        received,
        offset: received,
        total,
      }, { 'Upload-Offset': String(received) });
    }

    if (req.method === 'HEAD') return fail(res, req, 400, 'HEAD needs a total for a resumable upload');

    const declared = Number(req.headers['content-length']);
    if (maxUpload && Number.isFinite(declared) && declared > maxUpload) {
      return fail(res, req, 413, `Upload is larger than ${maxUpload} bytes`);
    }

    const plainPart = `.${base}${PART_SUFFIX}`;
    let partPath = path.join(
      dirFull,
      Buffer.byteLength(plainPart) <= 250 ? plainPart : `.fileserve-${crypto.randomBytes(8).toString('hex')}${PART_SUFFIX}`,
    );
    if (await lstatOrNull(partPath)) {
      partPath = path.join(dirFull, `.fileserve-${crypto.randomBytes(8).toString('hex')}${PART_SUFFIX}`);
    }

    let size = 0;
    let aborted = false;
    req.on('aborted', () => { aborted = true; });

    const counter = new Transform({
      transform(chunk, encoding, callback) {
        size += chunk.length;
        if (maxUpload && size > maxUpload) {
          callback(httpError(413, `Upload is larger than ${maxUpload} bytes`));
          return;
        }
        callback(null, chunk);
      },
    });

    // The body goes straight to disk: no buffering, no temp copy in memory.
    // flags 'wx' also keeps two uploads of the same name from sharing a part file.
    const out = fs.createWriteStream(partPath, { flags: 'wx', mode: 0o600 });
    try {
      await pipeline(req, counter, out);
    } catch (err) {
      try { await fsp.unlink(partPath); } catch { /* already gone */ }
      if (res.writableEnded || res.destroyed) return undefined;
      if (err.status === 413) return fail(res, req, 413, err.message);
      if (aborted) return undefined;
      return fail(res, req, 400, 'Upload failed');
    }

    return finishUpload(res, req, dirFull, base, partPath, size);
  }

  // ---------- static ----------

  async function serveFile(req, res, full, download, notFound = notFoundPage) {
    let real;
    try { real = await fsp.realpath(full); } catch { return notFound(res, req); }
    if (real !== full) return notFound(res, req);
    const st = await statOrNull(full);
    if (!st || !st.isFile()) return notFound(res, req);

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

  function serveBrandAsset(req, res, key) {
    const asset = brandAssets.get(key);
    if (!asset) {
      return send(res, req, 404, 'Branding asset is not configured', 'text/plain; charset=utf-8', {
        'Cache-Control': 'no-store',
      });
    }
    if (req.headers['if-none-match'] === asset.etag) {
      res.writeHead(304, { ETag: asset.etag, 'Cache-Control': 'public, max-age=86400' });
      return res.end();
    }
    return send(res, req, 200, asset.buf, asset.type, {
      'Cache-Control': 'public, max-age=86400',
      ETag: asset.etag,
    });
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
      res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Fileserve-Token, X-Stop-Token, X-Confirm-Name');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, X-Thumb-Meta');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const { pathname } = url;

    // Public share links live outside the login gate; handleShare enforces
    // their own scope, expiry and password rules.
    if (pathname === '/s' || pathname.startsWith('/s/')) {
      return await handleShare(req, res, url);
    }

    // The login machinery, the health probe and the two assets the share page
    // needs are the only things reachable without a session. Everything else
    // (page, files, API, assets) waits.
    const exempt = (
      pathname === '/_login'
      || pathname === '/_api/login'
      || pathname === '/_api/health'
      || pathname === '/favicon.ico'
      || pathname === '/_app/style.css'
      || pathname === '/_app/favicon.svg'
      || pathname === '/_app/share.js'
      || pathname === '/_app/brand/logo'
      || pathname === '/_app/brand/custom.css'
    );

    if (authRequired && !exempt && !requestUser(req)) {
      if (pathname.startsWith('/_api/')) return fail(res, req, 401, 'Authentication required');
      const accept = String(req.headers.accept || '');
      if ((req.method === 'GET' || req.method === 'HEAD') && accept.includes('text/html')) {
        const next = `${pathname}${url.search || ''}`;
        res.writeHead(302, {
          Location: `/_login?next=${encodeURIComponent(next)}`,
          'Cache-Control': 'no-store',
        });
        return res.end();
      }
      return fail(res, req, 401, 'Authentication required');
    }

    if (pathname === '/_login') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
      return loginPage(res, req, url);
    }

    if (pathname === '/_api/health') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
      return send(res, req, 200, 'ok', 'text/plain; charset=utf-8', { 'Cache-Control': 'no-store' });
    }

    if (pathname === '/_api/login') return await apiLogin(res, req);
    if (pathname === '/_api/logout') return apiLogout(res, req);

    if (pathname === '/favicon.ico') {
      const asset = assets.get('favicon.svg');
      if (asset) return send(res, req, 200, asset.buf, 'image/svg+xml', { 'Cache-Control': 'public, max-age=86400' });
      return res.writeHead(204).end();
    }

    if (pathname.startsWith('/_app/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
      if (pathname === '/_app/brand/logo') return serveBrandAsset(req, res, 'logo');
      if (pathname === '/_app/brand/custom.css') return serveBrandAsset(req, res, 'css');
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
          case 'upload':
            return await apiUpload(res, req, url);
          case 'mkdir':
            return await apiMkdir(res, req);
          case 'rename':
            return await apiRename(res, req);
          case 'copy':
            return await apiCopy(res, req);
          case 'move':
            return await apiMove(res, req);
          case 'delete':
            return await apiDelete(res, req);
          case 'save':
            return await apiSave(res, req);
          case 'zip':
            if (req.method === 'POST') {
              let body;
              try { body = await readJSON(req); } catch (err) { return fail(res, req, err.status || 400, err.message); }
              return await apiZip(res, req, url, rootScope(), body);
            }
            if (req.method !== 'GET') return fail(res, req, 405, 'Use GET or POST');
            return await apiZip(res, req, url, rootScope());
          case 'disk':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return sendJSON(res, req, 200, await diskInfo());
          case 'subs':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiSubs(res, req, url);
          case 'vtt':
            if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, req, 405, 'Method not allowed');
            return await apiVtt(res, req, url);
          case 'share':
            return await apiShareCreate(res, req);
          case 'shares':
            return await apiSharesList(res, req);
          case 'share/revoke':
            return await apiShareRevoke(res, req);
          default:
            return fail(res, req, 404, 'Unknown API endpoint');
        }
      } catch (err) {
        return fail(res, req, err.status || 500, err.message || 'Server error');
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
    closeShares().catch(() => {});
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
    features: { ...feats },
    auth: authOn,
    ready: sharesReady,
    get shareStoreKind() { return shareStoreKind; },
    get shareStore() { return shareStore; },
    closeShares,
    stop,
    get stopping() { return stopped || stoppingFromWeb; },
    assetsLoaded: assets.size,
  };
}
