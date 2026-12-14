import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createWizard } from '../lib/cli-wizard.js';
import { defaultConfig, loadConfig } from '../lib/config.js';

async function tmpDir(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-wizard-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

function select(wizard, field) {
  const index = wizard.items().findIndex((item) => item.path === field);
  assert.notEqual(index, -1, `no item for ${field}`);
  wizard.state.cursor = index;
}

function selectAction(wizard, action) {
  const index = wizard.items().findIndex((item) => item.action === action);
  assert.notEqual(index, -1, `no action ${action}`);
  wizard.state.cursor = index;
}

async function type(wizard, text) {
  for (const char of Array.from(text)) {
    await wizard.handle(char === ' ' ? 'space' : char);
  }
}

async function clearField(wizard) {
  const length = Array.from(wizard.state.edit.buffer).length;
  for (let i = 0; i < length; i += 1) await wizard.handle('backspace');
}

test('the menu covers every section and feature', () => {
  const wizard = createWizard(defaultConfig(), { configFile: '/tmp/fileserve-test.json' });
  const labels = wizard.items().filter((item) => item.type === 'header').map((item) => item.label);
  assert.deepEqual(labels, ['Folder & network', 'Features', 'Shares', 'Login', 'Display']);

  for (const feature of ['upload', 'mkdir', 'rename', 'copy', 'move', 'delete', 'share', 'stop', 'wipe']) {
    assert.ok(wizard.items().some((item) => item.path === `features.${feature}`), feature);
  }
  const wipe = wizard.items().find((item) => item.path === 'features.wipe');
  assert.equal(wipe.danger, true);

  const rendered = wizard.render({ columns: 100, rows: 60, color: false }).join('\n');
  assert.match(rendered, /fileserve config/);
  assert.match(rendered, /Folder & network/);
  assert.match(rendered, /Set password/);
  assert.match(rendered, /Regenerate session/);
  assert.match(rendered, /Ctrl\+C abort/);
});

test('features toggle and choices cycle', async () => {
  const wizard = createWizard(defaultConfig(), { configFile: '/tmp/fileserve-test.json' });
  const before = wizard.state.config.features.upload;

  select(wizard, 'features.upload');
  await wizard.handle('space');
  assert.equal(wizard.state.config.features.upload, !before);
  assert.equal(wizard.state.dirty, true);

  select(wizard, 'features.upload');
  await wizard.handle('enter');
  assert.equal(wizard.state.config.features.upload, before);

  select(wizard, 'shares.store');
  assert.equal(wizard.state.config.shares.store, 'memory');
  await wizard.handle('enter');
  assert.equal(wizard.state.config.shares.store, 'sqlite');
  await wizard.handle('enter');
  assert.equal(wizard.state.config.shares.store, 'memory');

  select(wizard, 'shares.defaultExpiry');
  await wizard.handle('space');
  assert.equal(wizard.state.config.shares.defaultExpiry, '7d');
});

test('text fields edit inline and show validation messages', async () => {
  const wizard = createWizard(defaultConfig(), { configFile: '/tmp/fileserve-test.json' });

  select(wizard, 'port');
  await wizard.handle('enter');
  assert.equal(wizard.state.mode, 'edit');
  await clearField(wizard);
  await type(wizard, '0');
  await wizard.handle('enter');
  assert.equal(wizard.state.mode, 'edit');
  assert.match(wizard.state.error, /between 1 and 65535/);

  await wizard.handle('backspace');
  await type(wizard, '9090');
  await wizard.handle('enter');
  assert.equal(wizard.state.mode, 'menu');
  assert.equal(wizard.state.config.port, 9090);
  assert.equal(wizard.state.error, '');

  select(wizard, 'publicUrl');
  await wizard.handle('enter');
  await type(wizard, 'not a url');
  await wizard.handle('enter');
  assert.equal(wizard.state.mode, 'edit');
  assert.match(wizard.state.error, /config: "publicUrl"/);

  await wizard.handle('escape');
  assert.equal(wizard.state.mode, 'menu');
  assert.equal(wizard.state.config.publicUrl, null);

  select(wizard, 'root');
  await wizard.handle('enter');
  await type(wizard, '~/Pictures');
  await wizard.handle('enter');
  assert.equal(wizard.state.config.root, path.join(os.homedir(), 'Pictures'));
});

test('setting a password hashes it and rotates the session secret', async () => {
  const initial = {
    ...defaultConfig(),
    auth: { username: '', passwordHash: '', secret: 'old-secret' },
  };
  const wizard = createWizard(initial, { configFile: '/tmp/fileserve-test.json' });

  selectAction(wizard, 'set-password');
  await wizard.handle('enter');
  assert.equal(wizard.state.mode, 'prompt');
  assert.equal(wizard.state.prompt.step, 'username');

  await type(wizard, 'alice');
  await wizard.handle('enter');
  assert.equal(wizard.state.prompt.step, 'password');

  await type(wizard, 'short');
  await wizard.handle('enter');
  assert.equal(wizard.state.prompt.step, 'password');
  assert.match(wizard.state.prompt.error, /at least 8/);

  await clearFieldPrompt(wizard);
  await type(wizard, 'longenough');
  await wizard.handle('enter');
  assert.equal(wizard.state.prompt.step, 'confirm');

  await type(wizard, 'different');
  await wizard.handle('enter');
  assert.equal(wizard.state.prompt.step, 'password');
  assert.match(wizard.state.prompt.error, /did not match/);

  await clearFieldPrompt(wizard);
  await type(wizard, 'longenough');
  await wizard.handle('enter');
  await type(wizard, 'longenough');
  await wizard.handle('enter');

  assert.equal(wizard.state.mode, 'menu');
  assert.equal(wizard.state.config.auth.username, 'alice');
  assert.match(wizard.state.config.auth.passwordHash, /^scrypt\$/);
  assert.notEqual(wizard.state.config.auth.secret, 'old-secret');
  assert.ok(wizard.state.config.auth.secret.length >= 32);
  assert.equal(wizard.state.dirty, true);

  const rendered = wizard.render({ columns: 100, rows: 60, color: false }).join('\n');
  assert.equal(rendered.includes('longenough'), false);
  assert.equal(rendered.includes(wizard.state.config.auth.passwordHash), false);
});

async function clearFieldPrompt(wizard) {
  const length = Array.from(wizard.state.prompt.buffer).length;
  for (let i = 0; i < length; i += 1) await wizard.handle('backspace');
}

test('clear login and regenerate secret', async () => {
  const initial = {
    ...defaultConfig(),
    auth: { username: 'me', passwordHash: 'scrypt$x', secret: 'old' },
  };
  const wizard = createWizard(initial, { configFile: '/tmp/fileserve-test.json' });

  selectAction(wizard, 'regenerate-secret');
  await wizard.handle('enter');
  assert.notEqual(wizard.state.config.auth.secret, 'old');
  assert.equal(wizard.state.config.auth.passwordHash, 'scrypt$x');

  selectAction(wizard, 'clear-login');
  await wizard.handle('enter');
  assert.deepEqual(wizard.state.config.auth, { username: '', passwordHash: '', secret: '', proxyHeader: '' });
});

test('quitting asks to save and writes a 0600 file', async (t) => {
  const dir = await tmpDir(t);
  const file = path.join(dir, 'config.json');
  const wizard = createWizard(defaultConfig(), { configFile: file });

  select(wizard, 'features.upload');
  await wizard.handle('space');
  await wizard.handle('q');
  assert.equal(wizard.state.mode, 'quit');
  await wizard.handle('y');
  assert.equal(wizard.state.quit, true);
  assert.equal(wizard.state.saveRequested, true);

  await wizard.save();
  assert.equal(wizard.state.saved, file);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(loadConfig(file).features.upload, true);

  const second = path.join(dir, 'discard.json');
  const discard = createWizard(defaultConfig(), { configFile: second });
  select(discard, 'features.delete');
  await discard.handle('space');
  await discard.handle('q');
  await discard.handle('n');
  assert.equal(discard.state.quit, true);
  assert.equal(discard.state.saveRequested, false);
  assert.equal(fs.existsSync(second), false);
});
