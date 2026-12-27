// Checks GitHub for a newer release. Never blocks startup, never throws, and
// caches the answer for a day so restarts do not hit the API.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const REPO = 'slimani-dev/fileserve';
export const PACKAGE = '@slimani-dev/fileserve';
export const REPO_URL = `https://github.com/${REPO}`;

const DAY = 24 * 60 * 60 * 1000;

function cacheFile() {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir() || os.tmpdir(), '.cache');
  return path.join(base, 'fileserve', 'update.json');
}

function parse(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version || '').trim());
  return m ? m.slice(1).map(Number) : null;
}

/** True when `a` is a higher x.y.z than `b`. */
export function isNewer(a, b) {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i += 1) {
    if (x[i] !== y[i]) return x[i] > y[i];
  }
  return false;
}

async function fetchLatest(current) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `fileserve/${current}` },
      signal: ctl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const version = String(data.tag_name || '').replace(/^v/, '');
    if (!parse(version)) return null;
    return { version, url: data.html_url || `${REPO_URL}/releases` };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolves to { latest, url, newer } or null when unknown (offline, rate
 * limited, no releases yet).
 */
export async function checkForUpdate(current) {
  const file = cacheFile();
  let latest = null;
  try {
    const cached = JSON.parse(await fs.readFile(file, 'utf8'));
    if (cached && Date.now() - cached.at < DAY && parse(cached.version)) latest = cached;
  } catch { /* no cache yet */ }

  if (!latest) {
    const fresh = await fetchLatest(current);
    if (!fresh) return null;
    latest = { ...fresh, at: Date.now() };
    try {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(latest));
    } catch { /* read-only cache dir: fine */ }
  }

  return { latest: latest.version, url: latest.url, newer: isNewer(latest.version, current) };
}
