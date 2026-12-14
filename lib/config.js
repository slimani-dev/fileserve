import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

// Every write feature a config file (or a CLI flag) can switch on or off.
// `stop` and `wipe` are not file writes but they act on the server / folder, so
// they live here too: the old behaviour was "stop on, wipe always available",
// now wipe is opt-in and share is waiting for a later phase.
export const FEATURE_NAMES = [
  'upload',
  'mkdir',
  'rename',
  'copy',
  'move',
  'delete',
  'edit',
  'share',
  'stop',
  'wipe',
];

const TOP_LEVEL = {
  root: 'string',
  port: 'port',
  host: 'host',
  all: 'boolean',
  thumbs: 'boolean',
  qr: 'boolean',
  publicUrl: 'url',
  trustProxy: 'boolean',
  maxUpload: 'maxUpload',
  features: 'object',
  auth: 'object',
  shares: 'object',
  branding: 'object',
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'string') return `"${value}"`;
  return String(value);
}

function typeError(key, expected, value) {
  throw new Error(`config: "${key}" must be ${expected}, got ${describe(value)}`);
}

function checkString(key, value, { allowEmpty = true } = {}) {
  if (typeof value !== 'string') typeError(key, 'a string', value);
  if (!allowEmpty && !value) typeError(key, 'a non-empty string', value);
  return value;
}

function checkBoolean(key, value) {
  if (typeof value !== 'boolean') typeError(key, 'true or false', value);
  return value;
}

function checkPort(key, value) {
  if (!Number.isInteger(value) || value < 0 || value > 65535) {
    typeError(key, 'a number between 0 and 65535', value);
  }
  return value;
}

function checkUrl(key, value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') typeError(key, 'a URL string or null', value);
  let parsed;
  try { parsed = new URL(value); } catch { typeError(key, 'a valid http(s) URL', value); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    typeError(key, 'an http:// or https:// URL', value);
  }
  return value;
}

function checkMaxUpload(key, value) {
  if (value === null) return null;
  if (!Number.isInteger(value) || value <= 0) {
    typeError(key, 'a positive number of bytes or null', value);
  }
  return value;
}

// Copy every key of `source` that is not part of the known shape, so a newer
// fileserve can still read a config written for it. `__proto__` and friends are
// skipped: a config file is data, it must never change an object's prototype.
function keepUnknown(source, known) {
  const out = {};
  for (const [key, value] of Object.entries(source)) {
    if (known.includes(key)) continue;
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    out[key] = value;
  }
  return out;
}

function normalizeObjectSection(name, value, known, normalizeKnown) {
  if (!isPlainObject(value)) typeError(name, 'an object', value);
  const out = { ...keepUnknown(value, known) };
  for (const key of known) {
    if (!(key in value)) continue;
    out[key] = normalizeKnown(key, value[key]);
  }
  return out;
}

function normalizeFeatures(value) {
  return normalizeObjectSection('features', value, FEATURE_NAMES, (key, item) => (
    checkBoolean(`features.${key}`, item)
  ));
}

function normalizeAuth(value) {
  return normalizeObjectSection('auth', value, ['username', 'passwordHash', 'secret', 'proxyHeader'], (key, item) => {
    if (key === 'username') return checkString(`auth.${key}`, item);
    if (key === 'passwordHash') return checkString(`auth.${key}`, item);
    if (key === 'proxyHeader') return checkString(`auth.${key}`, item);
    return checkString(`auth.${key}`, item);
  });
}

function normalizeBranding(value) {
  return normalizeObjectSection('branding', value, ['name', 'logo', 'css'], (key, item) => (
    checkString(`branding.${key}`, item)
  ));
}

const SHARE_EXPIRY_CHOICES = ['1h', '24h', '72h', '7d', 'never'];
export { SHARE_EXPIRY_CHOICES };

function normalizeShares(value) {
  return normalizeObjectSection('shares', value, ['store', 'path', 'defaultExpiry'], (key, item) => {
    if (key === 'path') {
      if (item === null) return null;
      return checkString(`shares.${key}`, item);
    }
    if (key === 'store') {
      if (item !== 'memory' && item !== 'sqlite') {
        typeError(`shares.${key}`, '"memory" or "sqlite"', item);
      }
      return item;
    }
    const expiry = checkString(`shares.${key}`, item, { allowEmpty: false });
    if (!SHARE_EXPIRY_CHOICES.includes(expiry)) {
      typeError(`shares.${key}`, `one of ${SHARE_EXPIRY_CHOICES.join(', ')}`, expiry);
    }
    return expiry;
  });
}

export function defaultConfig() {
  return {
    root: null,
    port: 8080,
    host: '0.0.0.0',
    all: false,
    thumbs: true,
    qr: true,
    publicUrl: null,
    trustProxy: false,
    maxUpload: null,
    features: {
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
    },
    auth: { username: '', passwordHash: '', secret: '', proxyHeader: '' },
    shares: { store: 'memory', path: null, defaultExpiry: '72h' },
    branding: { name: '', logo: '', css: '' },
  };
}

// Merge a parsed config object over the defaults. Known keys are type-checked,
// unknown keys are carried over untouched. `base` is useful for layering (for
// example defaults -> config file), tests use the plain defaults.
export function normalizeConfig(input, base = defaultConfig()) {
  if (!isPlainObject(input)) throw new Error('config: expected a JSON object');

  const out = { ...base, ...keepUnknown(input, Object.keys(TOP_LEVEL)) };

  for (const [key, kind] of Object.entries(TOP_LEVEL)) {
    if (!(key in input)) continue;
    const value = input[key];
    switch (kind) {
      case 'string':
        if (value === null) out[key] = null;
        else out[key] = checkString(key, value);
        break;
      case 'port':
        out[key] = checkPort(key, value);
        break;
      case 'host':
        out[key] = checkString(key, value, { allowEmpty: false });
        break;
      case 'boolean':
        out[key] = checkBoolean(key, value);
        break;
      case 'url':
        out[key] = checkUrl(key, value);
        break;
      case 'maxUpload':
        out[key] = checkMaxUpload(key, value);
        break;
      case 'object':
        if (key === 'features') {
          out.features = { ...base.features, ...normalizeFeatures(value) };
        } else if (key === 'auth') {
          out.auth = { ...base.auth, ...normalizeAuth(value) };
        } else if (key === 'shares') {
          out.shares = { ...base.shares, ...normalizeShares(value) };
        } else if (key === 'branding') {
          out.branding = { ...base.branding, ...normalizeBranding(value) };
        }
        break;
      default:
        break;
    }
  }

  return out;
}

export function configPath() {
  const home = os.homedir();
  const base = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(base, 'fileserve', 'config.json');
}

// Environment overrides, applied between the config file and CLI flags.
// FILESERVE_ALLOW is handled separately because it only switches features on.
export function envOverrides(env = process.env) {
  const partial = {};
  const text = (name) => (typeof env[name] === 'string' ? env[name] : undefined);

  const port = text('FILESERVE_PORT');
  if (port !== undefined && port.trim() !== '') partial.port = Number(port);
  const host = text('FILESERVE_HOST');
  if (host !== undefined && host !== '') partial.host = host;
  const publicUrl = text('FILESERVE_PUBLIC_URL');
  if (publicUrl !== undefined) partial.publicUrl = publicUrl;

  const auth = {};
  const username = text('FILESERVE_USERNAME');
  if (username !== undefined) auth.username = username;
  const passwordHash = text('FILESERVE_PASSWORD_HASH');
  if (passwordHash !== undefined) auth.passwordHash = passwordHash;
  const secret = text('FILESERVE_SECRET');
  if (secret !== undefined) auth.secret = secret;
  if (Object.keys(auth).length) partial.auth = auth;

  return partial;
}

export function applyEnv(config, env = process.env) {
  let merged = config;
  const partial = envOverrides(env);
  if (Object.keys(partial).length) {
    try {
      merged = normalizeConfig(partial, config);
    } catch (err) {
      throw new Error(`env: ${err.message}`);
    }
  }

  const allow = env.FILESERVE_ALLOW;
  if (typeof allow === 'string' && allow.trim() !== '') {
    const names = allow.split(',').map((name) => name.trim()).filter(Boolean);
    for (const name of names) {
      if (!FEATURE_NAMES.includes(name)) {
        throw new Error(`env: FILESERVE_ALLOW has unknown feature "${name}" (choose from ${FEATURE_NAMES.join(', ')})`);
      }
    }
    merged = { ...merged, features: { ...merged.features } };
    for (const name of names) merged.features[name] = true;
  }

  return merged;
}

export function loadEffectiveConfig(file = configPath(), env = process.env) {
  return applyEnv(loadConfig(file), env);
}

// Logo and CSS are file paths written in the config; relative paths belong to
// the config file's folder, not the process working directory.
export function resolveBrandingPaths(config, configFile = configPath()) {
  const branding = config.branding || { name: '', logo: '', css: '' };
  const base = path.dirname(path.resolve(configFile));
  const resolve = (value) => {
    if (typeof value !== 'string' || !value) return '';
    return path.resolve(base, value.startsWith('~/') ? path.join(os.homedir(), value.slice(2)) : value);
  };
  return {
    name: typeof branding.name === 'string' ? branding.name : '',
    logo: resolve(branding.logo),
    css: resolve(branding.css),
  };
}

// Printed by `fileserve config --show`: the shape stays the same, but secrets
// only reveal whether they are set.
export function redactConfig(config) {
  const copy = structuredClone(config);
  if (copy.auth && typeof copy.auth === 'object') {
    copy.auth.passwordHash = copy.auth.passwordHash ? '(set)' : '(not set)';
    copy.auth.secret = copy.auth.secret ? '(set)' : '(not set)';
  }
  return copy;
}

// Read a config file. A missing file is not an error: it simply means "use the
// defaults" and the config wizard (a later phase) creates it on demand.
export function loadConfig(file = configPath()) {
  const target = file || configPath();
  let text;
  try {
    text = fs.readFileSync(target, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return defaultConfig();
    throw new Error(`config: cannot read ${target}: ${err.message}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`config: ${target} is not valid JSON (${err.message})`);
  }

  try {
    return normalizeConfig(parsed);
  } catch (err) {
    throw new Error(`${err.message} (${target})`);
  }
}

// Write the config atomically: a 0600 temp file in the same directory, then a
// rename. Never leave a half-written file behind.
export function saveConfig(file, cfg) {
  const target = file || configPath();
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(cfg, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, target);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch { /* nothing to clean */ }
    throw err;
  }
  return target;
}
