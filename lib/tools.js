import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const binCache = new Map();

/** True when an executable is reachable through PATH. */
export function hasBin(name) {
  if (binCache.has(name)) return binCache.get(name);
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  let found = false;
  for (const dir of dirs) {
    const full = path.join(dir, name);
    try {
      const st = fs.statSync(full);
      if (st.isFile() && st.mode & 0o111) { found = true; break; }
    } catch { /* keep looking */ }
  }
  binCache.set(name, found);
  return found;
}

export function detectTools() {
  return {
    ffmpeg: hasBin('ffmpeg') ? 'ffmpeg' : null,
    ffprobe: hasBin('ffprobe') ? 'ffprobe' : null,
    magick: hasBin('magick') ? 'magick' : hasBin('convert') ? 'convert' : null,
    identify: hasBin('magick') ? 'magick' : hasBin('identify') ? 'identify' : null,
    vips: hasBin('vipsthumbnail') ? 'vipsthumbnail' : null,
    pdftoppm: hasBin('pdftoppm') ? 'pdftoppm' : null,
    pdfinfo: hasBin('pdfinfo') ? 'pdfinfo' : null,
    zip: hasBin('zip') ? 'zip' : null,
  };
}

/** Spawn a process, collect stdout/stderr, never throw. */
export function run(cmd, args, { timeout = 45000, maxBuffer = 4 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ ok: false, code: -1, stdout: '', stderr: String(err.message), killed: false });
      return;
    }

    let stdout = '';
    let stderr = '';
    let killed = false;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      killed = true;
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
    }, timeout);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < maxBuffer) stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < maxBuffer) stderr += chunk.toString();
    });
    child.on('error', (err) => {
      finish({ ok: false, code: -1, stdout, stderr: err.message, killed });
    });
    child.on('close', (code) => {
      finish({ ok: !killed && code === 0, code, stdout, stderr, killed });
    });
  });
}
