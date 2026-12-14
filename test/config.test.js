import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  applyEnv,
  configPath,
  defaultConfig,
  envOverrides,
  loadConfig,
  normalizeConfig,
  redactConfig,
  resolveBrandingPaths,
  saveConfig,
} from '../lib/config.js';

async function tmpDir(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-config-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('a missing config file means defaults', async (t) => {
  const dir = await tmpDir(t);
  const cfg = loadConfig(path.join(dir, 'nope.json'));
  assert.deepEqual(cfg, defaultConfig());
  assert.equal(fs.existsSync(path.join(dir, 'nope.json')), false);
});

test('saveConfig writes 0600 and round-trips', async (t) => {
  const dir = await tmpDir(t);
  const file = path.join(dir, 'nested', 'config.json');
  const cfg = {
    ...defaultConfig(),
    port: 9000,
    features: { ...defaultConfig().features, upload: true },
  };

  saveConfig(file, cfg);
  const mode = fs.statSync(file).mode & 0o777;
  assert.equal(mode, 0o600);

  const loaded = loadConfig(file);
  assert.equal(loaded.port, 9000);
  assert.equal(loaded.features.upload, true);
  assert.equal(loaded.features.delete, false);
});

test('unknown keys survive normalization', () => {
  const cfg = normalizeConfig({
    port: 1234,
    futureThing: { hello: 'world' },
    features: { upload: true, futureFeature: true },
    auth: { username: 'me', extra: 1 },
  });
  assert.equal(cfg.port, 1234);
  assert.deepEqual(cfg.futureThing, { hello: 'world' });
  assert.equal(cfg.features.upload, true);
  assert.equal(cfg.features.futureFeature, true);
  assert.equal(cfg.features.stop, true);
  assert.equal(cfg.auth.extra, 1);
  assert.equal(cfg.features.edit, false);
  assert.equal(cfg.auth.proxyHeader, '');
});

test('invalid types produce a clear error', () => {
  assert.throws(() => normalizeConfig({ port: 'nope' }), /"port" must be a number between 0 and 65535/);
  assert.throws(() => normalizeConfig({ port: 70000 }), /"port"/);
  assert.throws(() => normalizeConfig({ features: { upload: 'yes' } }), /"features\.upload" must be true or false/);
  assert.throws(() => normalizeConfig({ auth: 'nope' }), /"auth" must be an object/);
  assert.throws(() => normalizeConfig({ publicUrl: 'not a url' }), /"publicUrl"/);
  assert.throws(() => normalizeConfig({ maxUpload: -1 }), /"maxUpload"/);
  assert.throws(() => normalizeConfig({ trustProxy: 'true' }), /"trustProxy" must be true or false/);
  assert.throws(() => normalizeConfig({ shares: { store: 'postgres' } }), /"shares\.store"/);
  assert.throws(() => normalizeConfig({ shares: { defaultExpiry: '5h' } }), /"shares\.defaultExpiry"/);
  assert.throws(() => normalizeConfig({ branding: 'nope' }), /"branding" must be an object/);
  assert.throws(() => normalizeConfig({ branding: { logo: 1 } }), /"branding\.logo"/);
  assert.throws(() => normalizeConfig({ auth: { proxyHeader: 1 } }), /"auth\.proxyHeader"/);
  assert.throws(() => normalizeConfig('hello'), /expected a JSON object/);
});

test('branding paths resolve against the config file folder', async (t) => {
  const dir = await tmpDir(t);
  const cfg = {
    ...defaultConfig(),
    branding: { name: 'Acme', logo: 'brand/logo.svg', css: '/abs/custom.css' },
  };
  const resolved = resolveBrandingPaths(cfg, path.join(dir, 'config.json'));
  assert.equal(resolved.name, 'Acme');
  assert.equal(resolved.logo, path.join(dir, 'brand', 'logo.svg'));
  assert.equal(resolved.css, '/abs/custom.css');
});

test('configPath follows XDG_CONFIG_HOME', () => {
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = '/tmp/opencode-xdg-test';
  try {
    assert.equal(configPath(), path.join('/tmp/opencode-xdg-test', 'fileserve', 'config.json'));
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
  }
});

test('invalid JSON names the file', async (t) => {
  const dir = await tmpDir(t);
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, '{ nope }');
  assert.throws(() => loadConfig(file), /is not valid JSON/);
});

test('environment overrides sit between the file and CLI flags', () => {
  const base = {
    ...defaultConfig(),
    port: 8080,
    host: '0.0.0.0',
    publicUrl: 'http://old.example',
    features: { ...defaultConfig().features, stop: true },
    auth: { username: '', passwordHash: '', secret: '' },
  };

  const env = {
    FILESERVE_PORT: '9090',
    FILESERVE_HOST: '127.0.0.1',
    FILESERVE_PUBLIC_URL: 'https://files.example.com',
    FILESERVE_USERNAME: 'me',
    FILESERVE_PASSWORD_HASH: 'scrypt$1$2$3$abc$def',
    FILESERVE_SECRET: 'env-secret',
    FILESERVE_ALLOW: 'upload, share',
  };

  const merged = applyEnv(base, env);
  assert.equal(merged.port, 9090);
  assert.equal(merged.host, '127.0.0.1');
  assert.equal(merged.publicUrl, 'https://files.example.com');
  assert.equal(merged.auth.username, 'me');
  assert.equal(merged.auth.passwordHash, 'scrypt$1$2$3$abc$def');
  assert.equal(merged.auth.secret, 'env-secret');
  assert.equal(merged.features.upload, true);
  assert.equal(merged.features.share, true);
  assert.equal(merged.features.delete, false);
  assert.equal(merged.features.stop, true);

  // The base object is not mutated.
  assert.equal(base.port, 8080);
  assert.equal(base.features.upload, false);
});

test('environment values are validated with clear messages', () => {
  const base = defaultConfig();
  assert.throws(() => applyEnv(base, { FILESERVE_PORT: 'nope' }), /env: .*"port"/);
  assert.throws(() => applyEnv(base, { FILESERVE_ALLOW: 'upload,nope' }), /FILESERVE_ALLOW has unknown feature "nope"/);
  assert.throws(() => applyEnv(base, { FILESERVE_PUBLIC_URL: 'not a url' }), /env: .*"publicUrl"/);
  assert.equal(applyEnv(base, { FILESERVE_HOST: '' }).host, '0.0.0.0');
});

test('envOverrides only reports variables that are present', () => {
  assert.deepEqual(envOverrides({}), {});
  assert.deepEqual(envOverrides({ FILESERVE_PORT: '' }), {});
  assert.deepEqual(envOverrides({ FILESERVE_PORT: '1234' }), { port: 1234 });
});

test('redactConfig hides the password hash and session secret', () => {
  const config = {
    ...defaultConfig(),
    auth: { username: 'me', passwordHash: 'scrypt$secrethash', secret: 'session-secret' },
  };
  const shown = redactConfig(config);
  assert.equal(shown.auth.username, 'me');
  assert.equal(shown.auth.passwordHash, '(set)');
  assert.equal(shown.auth.secret, '(set)');
  assert.equal(JSON.stringify(shown).includes('secrethash'), false);
  assert.equal(JSON.stringify(shown).includes('session-secret'), false);

  const empty = redactConfig(defaultConfig());
  assert.equal(empty.auth.passwordHash, '(not set)');
  assert.equal(empty.auth.secret, '(not set)');
});
