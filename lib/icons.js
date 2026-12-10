// Resolves real icon files from the system's freedesktop icon themes.
// Falls back to nothing (the UI ships its own inline glyphs).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NAMES = {
  dir: ['folder', 'folder-blue', 'inode-directory'],
  image: ['image-x-generic'],
  video: ['video-x-generic'],
  audio: ['audio-x-generic'],
  pdf: ['x-office-document', 'application-pdf'],
  doc: ['x-office-document'],
  sheet: ['x-office-spreadsheet'],
  slides: ['x-office-presentation'],
  text: ['text-x-generic'],
  code: ['text-x-script', 'text-x-generic'],
  archive: ['package-x-generic'],
  font: ['font-x-generic'],
  other: ['text-x-generic'],
};

const EXT_OK = new Set(['.svg', '.png']);

let index = null; // Map<name, {file, score}[]>

function roots() {
  return [
    path.join(os.homedir(), '.local/share/icons'),
    path.join(os.homedir(), '.icons'),
    '/usr/local/share/icons',
    '/usr/share/icons',
    '/usr/share/pixmaps',
  ];
}

function themeOf(root, file) {
  const rel = path.relative(root, file).split(path.sep);
  return rel[0] || '';
}

function score(file, root) {
  const theme = themeOf(root, file);
  let s = 0;
  if (file.endsWith('.svg')) s += 8;
  if (/\/scalable\//.test(file)) s += 2;
  const size = file.match(/\/(\d+)x\1\//);
  if (size) s += Math.min(Number(size[1]), 256) / 64;
  if (/^(Yaru|Adwaita|Papirus|breeze)/i.test(theme)) s += 4;
  else if (/^hicolor/i.test(theme)) s += 2;
  else if (/HighContrast|DMZ|locolor|Contrast/i.test(theme)) s -= 6;
  s -= file.split('/').length * 0.05;
  return s;
}

function walk(root, wanted, found, depth = 0, budget = { n: 0 }) {
  if (depth > 5 || budget.n > 250000) return;
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    budget.n += 1;
    if (budget.n > 250000) return;
    const full = path.join(root, entry.name);
    let isDir = entry.isDirectory();
    if (entry.isSymbolicLink()) {
      try { isDir = fs.statSync(full).isDirectory(); } catch { isDir = false; }
    }
    if (isDir) {
      walk(full, wanted, found, depth + 1, budget);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!EXT_OK.has(ext)) continue;
    const name = entry.name.slice(0, -ext.length);
    if (!wanted.has(name)) continue;
    if (!found.has(name)) found.set(name, []);
    found.get(name).push({ file: full, score: score(full, root) });
  }
}

function buildIndex() {
  const wanted = new Set();
  for (const list of Object.values(NAMES)) for (const name of list) wanted.add(name);

  const found = new Map();
  for (const root of roots()) walk(root, wanted, found);

  const best = new Map();
  for (const [name, list] of found) {
    list.sort((a, b) => b.score - a.score);
    if (list[0]) best.set(name, list[0].file);
  }
  return best;
}

/** Absolute path of a themed icon for a kind, or null. */
export function resolveSystemIcon(kind) {
  if (!index) index = buildIndex();
  const candidates = NAMES[kind] || NAMES.other;
  for (const name of candidates) {
    const file = index.get(name);
    if (file) return file;
  }
  return null;
}

export function iconContentType(file) {
  return file.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
}
