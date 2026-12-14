import os from 'node:os';
import path from 'node:path';

export const FEATURE_ORDER = ['upload', 'mkdir', 'rename', 'copy', 'move', 'delete', 'edit', 'share', 'stop', 'wipe'];

export const FEATURE_LABELS = {
  upload: 'upload',
  mkdir: 'new folder',
  rename: 'rename',
  copy: 'copy',
  move: 'move',
  delete: 'delete',
  edit: 'edit files',
  share: 'share links',
  stop: 'stop button',
  wipe: 'wipe',
};

// Features that change files (plus wipe, which deletes them all).
export const WRITE_FEATURES = ['upload', 'mkdir', 'rename', 'copy', 'move', 'delete', 'edit', 'wipe'];

// What `--edit` turns on. Share/wipe/stop stay explicit.
export const EDIT_FEATURES = ['upload', 'mkdir', 'rename', 'copy', 'move', 'delete', 'edit'];

export function tildeize(target) {
  const home = os.homedir();
  if (!target || !target.startsWith(home)) return target;
  return `~${target.slice(home.length)}`;
}

export function expandHome(target) {
  if (typeof target !== 'string') return target;
  if (target === '~') return os.homedir();
  if (target.startsWith('~/')) return path.join(os.homedir(), target.slice(2));
  return target;
}

export function resolveUserPath(target) {
  return path.resolve(expandHome(target));
}

export function isLoopbackHost(host) {
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
}
