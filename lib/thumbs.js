import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { run } from './tools.js';

const W = 640;
const H = 400;
const PREVIEW = 2048;

const META_KINDS = new Set(['image', 'video', 'audio', 'pdf']);

function sha1(text) {
  return crypto.createHash('sha1').update(text).digest('hex');
}

const ALPHA_EXTS = new Set(['png', 'gif', 'webp', 'avif', 'ico', 'heic', 'heif', 'tif', 'tiff']);

function imageExt(name) {
  const ext = String(name || '').split('.').pop().toLowerCase();
  return ALPHA_EXTS.has(ext) ? '.png' : '.jpg';
}

function createLimiter(max) {
  let active = 0;
  const waiting = [];

  const pump = () => {
    while (active < max && waiting.length) {
      const job = waiting.shift();
      active += 1;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => {
          active -= 1;
          pump();
        });
    }
  };

  return (fn) => new Promise((resolve, reject) => {
    waiting.push({ fn, resolve, reject });
    pump();
  });
}

async function fileSize(file) {
  try {
    const st = await fsp.stat(file);
    return st.size;
  } catch {
    return 0;
  }
}

function parseFfprobe(json) {
  const out = {};
  const streams = Array.isArray(json.streams) ? json.streams : [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');

  if (video && video.width && video.height) {
    out.width = Number(video.width);
    out.height = Number(video.height);
  }

  const duration = Number(json?.format?.duration) || Number(video?.duration) || Number(audio?.duration);
  if (Number.isFinite(duration) && duration > 0) out.duration = Math.round(duration * 1000) / 1000;

  if (video?.codec_name) out.codec = video.codec_name;
  else if (audio?.codec_name) out.codec = audio.codec_name;

  if (audio) {
    if (audio.sample_rate) out.sampleRate = Number(audio.sample_rate);
    if (audio.channels) out.channels = Number(audio.channels);
  }

  const bitrate = Number(json?.format?.bit_rate);
  if (bitrate) out.bitrate = bitrate;

  return out;
}

export function createThumbnailer({ tools, enabled = true, cacheDir } = {}) {
  const dir = cacheDir || path.join(
    process.env.XDG_CACHE_HOME || path.join(os.homedir() || os.tmpdir(), '.cache'),
    'fileserve', 'thumbs',
  );
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* read-only cache */ }

  const mem = new Map();
  const metaMem = new Map();
  const limit = createLimiter(3);
  // Separate pool: generate() runs inside `limit` and calls meta(); sharing one
  // pool deadlocks once every slot waits on a nested meta job.
  const metaLimit = createLimiter(3);

  const engine = {
    image: tools.magick || tools.vips || (tools.ffmpeg ? 'ffmpeg' : null),
    video: tools.ffmpeg ? 'ffmpeg' : null,
    audio: tools.ffmpeg ? 'ffmpeg' : null,
    pdf: tools.pdftoppm ? 'pdftoppm' : tools.magick ? tools.magick : null,
  };

  function supports(kind, name) {
    if (!enabled) return false;
    if (kind === 'image' && /\.svg$/i.test(name || '')) return true;
    return Boolean(engine[kind]);
  }

  function engineLabel() {
    if (!enabled) return 'off';
    const names = [...new Set(Object.values(engine).filter(Boolean))];
    if (!names.length) return 'unavailable';
    return names.join(' · ');
  }

  // ---- metadata ---------------------------------------------------------

  async function probeMedia(full, kind, name) {
    if (tools.ffprobe) {
      const r = await run(tools.ffprobe, [
        '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', full,
      ], { timeout: 20000 });
      if (r.ok && r.stdout) {
        try {
          const meta = parseFfprobe(JSON.parse(r.stdout));
          if (kind === 'image' && (!meta.width || !meta.height)) {
            const dims = await magickDims(full);
            if (dims) Object.assign(meta, dims);
          }
          return meta;
        } catch { /* fall through */ }
      }
    }
    if (kind === 'image') {
      const dims = await magickDims(full);
      if (dims) return dims;
    }
    return {};
  }

  async function magickDims(full) {
    if (!tools.identify) return null;
    const args = tools.identify === 'magick'
      ? ['identify', '-format', '%w %h', `${full}[0]`]
      : ['-format', '%w %h', `${full}[0]`];
    const r = await run(tools.identify, args, { timeout: 15000 });
    if (!r.ok) return null;
    const [w, h] = r.stdout.trim().split(/\s+/).map(Number);
    return w && h ? { width: w, height: h } : null;
  }

  async function probePdf(full) {
    if (!tools.pdfinfo) return {};
    const r = await run(tools.pdfinfo, [full], { timeout: 15000 });
    if (!r.ok) return {};
    const out = {};
    const pages = r.stdout.match(/^Pages:\s+(\d+)/m);
    if (pages) out.pages = Number(pages[1]);
    const size = r.stdout.match(/^Page size:\s+(.+)$/m);
    if (size) out.pageSize = size[1].trim();
    return out;
  }

  async function meta(full, kind, name) {
    if (!META_KINDS.has(kind)) return {};
    let st;
    try { st = await fsp.stat(full); } catch { return {}; }
    const key = sha1(`${full}|${st.size}|${st.mtimeMs}|meta`);
    if (metaMem.has(key)) return metaMem.get(key);

    const entry = await metaLimit(async () => {
      let out = {};
      try {
        if (kind === 'pdf') out = await probePdf(full);
        else out = await probeMedia(full, kind, name);
      } catch {
        out = {};
      }
      try {
        await fsp.writeFile(path.join(dir, `${key}.meta.json`), JSON.stringify(out));
      } catch { /* ignore */ }
      return out;
    });

    metaMem.set(key, entry);
    return entry;
  }

  // ---- generation -------------------------------------------------------

  function ffmpegScale() {
    return `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
  }

  async function makeImage(full, target) {
    if (tools.magick) {
      const src = /[[\]*?@]/.test(full) ? full : `${full}[0]`;
      const r = await run(tools.magick, [
        src, '-auto-orient', '-background', 'none',
        '-thumbnail', `${W}x${H}^`,
        '-gravity', 'center', '-extent', `${W}x${H}`,
        '-strip', '-quality', '82', target,
      ], { timeout: 60000 });
      if (r.ok && await fileSize(target)) return true;
    }

    if (tools.vips) {
      const r = await run(tools.vips, [full, '-s', `${W}x${H}`, '-o', target], { timeout: 60000 });
      if (r.ok && await fileSize(target)) return true;
    }

    if (tools.ffmpeg) {
      const r = await run(tools.ffmpeg, [
        '-y', '-v', 'error', '-i', full, '-frames:v', '1',
        '-vf', ffmpegScale(), '-q:v', '3', target,
      ], { timeout: 60000 });
      if (r.ok && await fileSize(target)) return true;
    }

    return false;
  }

  async function makeVideo(full, target, meta) {
    if (!tools.ffmpeg) return false;
    const duration = Number(meta?.duration) || 0;
    const stamp = duration ? Math.min(Math.max(duration * 0.1, 0.3), 10) : 1;

    for (const ss of [stamp, 0]) {
      const r = await run(tools.ffmpeg, [
        '-y', '-v', 'error', '-ss', String(ss), '-i', full,
        '-frames:v', '1', '-vf', ffmpegScale(), '-q:v', '3', target,
      ], { timeout: 60000 });
      if (r.ok && await fileSize(target)) return true;
    }
    return false;
  }

  async function makeAudio(full, target) {
    if (!tools.ffmpeg) return false;
    const r = await run(tools.ffmpeg, [
      '-y', '-v', 'error', '-i', full,
      '-filter_complex', `aformat=channel_layouts=mono,showwavespic=s=${W}x${H}:colors=#7c9cff`,
      '-frames:v', '1', target,
    ], { timeout: 60000 });
    return r.ok && (await fileSize(target)) > 0;
  }

  async function makePdf(full, target) {
    if (tools.pdftoppm) {
      const prefix = target.replace(/\.jpg$/, '');
      const r = await run(tools.pdftoppm, [
        '-jpeg', '-f', '1', '-l', '1',
        '-scale-to-x', String(W), '-scale-to-y', '-1',
        '-singlefile', full, prefix,
      ], { timeout: 60000 });
      if (r.ok && await fileSize(target)) return true;
    }

    if (tools.magick) {
      const r = await run(tools.magick, [
        '-density', '110', `${full}[0]`,
        '-background', 'white', '-alpha', 'remove',
        '-thumbnail', `${W}x${H}`, '-quality', '82', target,
      ], { timeout: 60000 });
      if (r.ok && await fileSize(target)) return true;
    }

    return false;
  }

  async function generate(full, kind, name, target) {
    let info = {};
    try { info = await meta(full, kind, name); } catch { info = {}; }

    let ok = false;
    if (kind === 'image') ok = await makeImage(full, target);
    else if (kind === 'video') ok = await makeVideo(full, target, info);
    else if (kind === 'audio') ok = await makeAudio(full, target);
    else if (kind === 'pdf') ok = await makePdf(full, target);

    return { ok, meta: info };
  }

  // ---- public api -------------------------------------------------------

  async function get(full, kind, name) {
    if (!enabled) return null;

    if (kind === 'image' && /\.svg$/i.test(name || '')) {
      return { file: full, passthrough: true, contentType: 'image/svg+xml', meta: {} };
    }
    if (!engine[kind]) return null;

    let st;
    try { st = await fsp.stat(full); } catch { return null; }

    const key = sha1(`${full}|${st.size}|${st.mtimeMs}|${kind}|${W}x${H}`);
    const cached = mem.get(key);
    if (cached) return cached;

    const ext = kind === 'audio' ? '.png' : kind === 'image' ? imageExt(name) : '.jpg';
    const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
    const target = path.join(dir, key + ext);
    const sidecar = path.join(dir, key + '.json');

    if (await fileSize(target)) {
      let metaInfo = {};
      try { metaInfo = JSON.parse(await fsp.readFile(sidecar, 'utf8')); } catch { metaInfo = {}; }
      if (!metaInfo || !Object.keys(metaInfo).length) {
        try { metaInfo = await meta(full, kind, name); } catch { metaInfo = {}; }
      }
      const result = {
        file: target,
        contentType,
        meta: metaInfo,
      };
      mem.set(key, result);
      return result;
    }

    let result = null;
    try {
      result = await limit(async () => {
        if (await fileSize(target)) {
          return { file: target, contentType, meta: await meta(full, kind, name) };
        }
        const { ok, meta: info } = await generate(full, kind, name, target);
        if (!ok) return null;
        try {
          await fsp.writeFile(sidecar, JSON.stringify(info || {}));
        } catch { /* ignore */ }
        return {
          file: target,
          contentType,
          meta: info,
        };
      });
    } catch {
      result = null;
    }

    if (result) mem.set(key, result);
    return result;
  }

  async function prune({ days = 30 } = {}) {
    let names;
    try { names = await fsp.readdir(dir); } catch { return 0; }
    const cutoff = Date.now() - days * 864e5;
    let removed = 0;
    for (const name of names) {
      const file = path.join(dir, name);
      try {
        const st = await fsp.stat(file);
        if (st.mtimeMs < cutoff) {
          await fsp.unlink(file);
          removed += 1;
        }
      } catch { /* ignore */ }
    }
    return removed;
  }

  // Downscaled image for the viewer: at most PREVIEW px on the long side, never
  // upscaled, first frame only. Lets huge originals open without loading them.
  async function preview(full, name) {
    if (!enabled || !engine.image) return null;
    if (/\.svgz?$/i.test(name || '')) {
      let st;
      try { st = await fsp.stat(full); } catch { return null; }
      return { file: full, passthrough: true, contentType: 'image/svg+xml', size: st.size };
    }

    let st;
    try { st = await fsp.stat(full); } catch { return null; }
    const key = sha1(`${full}|${st.size}|${st.mtimeMs}|preview|${PREVIEW}`);
    const cached = mem.get(key);
    if (cached && await fileSize(cached.file)) return cached;

    const alpha = imageExt(name) === '.png';
    const candidates = [
      tools.magick ? { ext: '.webp', type: 'image/webp' } : null,
      { ext: alpha ? '.png' : '.jpg', type: alpha ? 'image/png' : 'image/jpeg' },
    ].filter(Boolean);

    for (const c of candidates) {
      const target = path.join(dir, `${key}${c.ext}`);
      if (await fileSize(target)) {
        const hit = { file: target, contentType: c.type };
        mem.set(key, hit);
        return hit;
      }
    }

    const result = await limit(async () => {
      for (const c of candidates) {
        const target = path.join(dir, `${key}${c.ext}`);
        if (await fileSize(target)) return { file: target, contentType: c.type };
        let ok = false;
        if (tools.magick) {
          const src = /[[\]*?@]/.test(full) ? full : `${full}[0]`;
          const r = await run(tools.magick, [
            src, '-auto-orient', '-resize', `${PREVIEW}x${PREVIEW}>`,
            '-strip', '-quality', '85', target,
          ], { timeout: 90000 });
          ok = r.ok && (await fileSize(target)) > 0;
        }
        if (!ok && tools.vips && c.ext !== '.webp') {
          const r = await run(tools.vips, [full, '-s', `${PREVIEW}x${PREVIEW}>`, '-o', target], { timeout: 90000 });
          ok = r.ok && (await fileSize(target)) > 0;
        }
        if (!ok && tools.ffmpeg && c.ext !== '.webp') {
          const r = await run(tools.ffmpeg, [
            '-y', '-v', 'error', '-i', full, '-frames:v', '1',
            '-vf', `scale='min(${PREVIEW},iw)':'min(${PREVIEW},ih)':force_original_aspect_ratio=decrease`,
            '-q:v', '3', target,
          ], { timeout: 90000 });
          ok = r.ok && (await fileSize(target)) > 0;
        }
        if (ok) return { file: target, contentType: c.type };
        fsp.unlink(target).catch(() => {});
      }
      return null;
    }).catch(() => null);

    if (result) mem.set(key, result);
    return result;
  }

  return { get, meta, preview, supports, engineLabel, prune, dir, W, H };
}
