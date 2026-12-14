import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  ALL_FEATURES,
  abortedUpload,
  boot,
  names,
  request,
  symlink,
  waitFor,
} from './helpers.js';

const READ_ONLY = {
  upload: false,
  mkdir: false,
  rename: false,
  copy: false,
  move: false,
  delete: false,
  share: false,
  stop: false,
  wipe: false,
};

test('health endpoint answers without a token', async (t) => {
  const { base } = await boot(t);
  const res = await request(base, 'GET', '/_api/health');
  assert.equal(res.status, 200);
  assert.equal(res.text, 'ok');
  const post = await request(base, 'POST', '/_api/health');
  assert.equal(post.status, 405);
});

test('read-only defaults: write endpoints stay off, wipe is opt-in', async (t) => {
  const { base, token, root, app } = await boot(t);
  assert.equal(app.features.upload, false);

  const mkdir = await request(base, 'POST', '/_api/mkdir', { token, json: { dir: '', name: 'x' } });
  assert.equal(mkdir.status, 403);

  const upload = await request(base, 'PUT', '/_api/upload?path=a.txt', { token, body: 'hello' });
  assert.equal(upload.status, 403);

  const del = await request(base, 'POST', '/_api/delete', { token, json: { paths: ['a.txt'] } });
  assert.equal(del.status, 403);

  const wipe = await request(base, 'POST', '/_api/wipe', {
    token,
    headers: { 'X-Confirm-Name': encodeURIComponent(path.basename(root)) },
  });
  assert.equal(wipe.status, 403);
});

test('stop obeys its feature flag', async (t) => {
  const { base, token } = await boot(t, { features: { ...READ_ONLY, stop: false } });
  const res = await request(base, 'POST', '/_api/stop', { token });
  assert.equal(res.status, 403);
});

test('CSRF: token and Origin are required on state changes', async (t) => {
  const { base, token } = await boot(t, { features: ALL_FEATURES });
  const body = { dir: '', name: 'one' };

  const missing = await request(base, 'POST', '/_api/mkdir', { json: body });
  assert.equal(missing.status, 403);

  const wrong = await request(base, 'POST', '/_api/mkdir', { token: 'not-the-token', json: body });
  assert.equal(wrong.status, 403);

  const evilOrigin = await request(base, 'POST', '/_api/mkdir', {
    token,
    json: body,
    headers: { Origin: 'http://evil.example' },
  });
  assert.equal(evilOrigin.status, 403);

  const goodOrigin = await request(base, 'POST', '/_api/mkdir', {
    token,
    json: body,
    headers: { Origin: base },
  });
  assert.equal(goodOrigin.status, 201);

  const method = await request(base, 'GET', '/_api/mkdir', { token });
  assert.equal(method.status, 405);
});

test('mkdir creates a folder, refuses an existing name', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });

  const made = await request(base, 'POST', '/_api/mkdir', { token, json: { dir: '', name: 'new folder' } });
  assert.equal(made.status, 201);
  assert.equal(made.json.path, 'new folder');
  assert.ok(fs.statSync(path.join(root, 'new folder')).isDirectory());

  const nested = await request(base, 'POST', '/_api/mkdir', { token, json: { dir: 'new folder', name: 'inner' } });
  assert.equal(nested.status, 201);

  const clash = await request(base, 'POST', '/_api/mkdir', { token, json: { dir: '', name: 'new folder' } });
  assert.equal(clash.status, 409);
});

test('rename renames, refuses an existing name and the root', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  fs.writeFileSync(path.join(root, 'b.txt'), 'b');

  const good = await request(base, 'POST', '/_api/rename', { token, json: { path: 'a.txt', name: 'renamed.txt' } });
  assert.equal(good.status, 200);
  assert.equal(good.json.path, 'renamed.txt');
  assert.ok(fs.existsSync(path.join(root, 'renamed.txt')));

  const clash = await request(base, 'POST', '/_api/rename', { token, json: { path: 'renamed.txt', name: 'b.txt' } });
  assert.equal(clash.status, 409);

  const rootRename = await request(base, 'POST', '/_api/rename', { token, json: { path: '', name: 'nope' } });
  assert.equal(rootRename.status, 403);
});

test('copy places a "Copy of" file next to the original with numbering', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  fs.writeFileSync(path.join(root, 'note.txt'), 'hello');

  const first = await request(base, 'POST', '/_api/copy', { token, json: { paths: ['note.txt'] } });
  assert.equal(first.status, 200);
  assert.equal(first.json.ok, true);
  assert.equal(first.json.results[0].path, 'Copy of note.txt');
  assert.equal(fs.readFileSync(path.join(root, 'Copy of note.txt'), 'utf8'), 'hello');

  const second = await request(base, 'POST', '/_api/copy', { token, json: { paths: ['note.txt'] } });
  assert.equal(second.json.results[0].path, 'Copy of note (1).txt');

  fs.mkdirSync(path.join(root, 'pics'));
  fs.writeFileSync(path.join(root, 'pics', 'one.jpg'), 'x');
  const folder = await request(base, 'POST', '/_api/copy', { token, json: { paths: ['pics'] } });
  assert.equal(folder.json.results[0].path, 'Copy of pics');
  assert.ok(fs.existsSync(path.join(root, 'Copy of pics', 'one.jpg')));
});

test('move moves into a folder and reports clashes per item', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  fs.mkdirSync(path.join(root, 'dest'));
  fs.writeFileSync(path.join(root, 'dest', 'clash.txt'), 'existing');
  fs.writeFileSync(path.join(root, 'clash.txt'), 'mine');

  const good = await request(base, 'POST', '/_api/move', { token, json: { paths: ['a.txt'], dest: 'dest' } });
  assert.equal(good.status, 200);
  assert.equal(good.json.ok, true);
  assert.equal(good.json.results[0].path, 'dest/a.txt');
  assert.ok(fs.existsSync(path.join(root, 'dest', 'a.txt')));

  const mixed = await request(base, 'POST', '/_api/move', { token, json: { paths: ['clash.txt'], dest: 'dest' } });
  assert.equal(mixed.status, 200);
  assert.equal(mixed.json.ok, false);
  assert.ok(mixed.json.results[0].error);
  assert.ok(fs.existsSync(path.join(root, 'clash.txt')));

  const outside = await request(base, 'POST', '/_api/move', { token, json: { paths: ['clash.txt'], dest: '../x' } });
  assert.equal(outside.status, 400);
});

test('delete removes files and folders permanently, never the root', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  fs.writeFileSync(path.join(root, 'gone.txt'), 'x');
  fs.mkdirSync(path.join(root, 'folder'));
  fs.writeFileSync(path.join(root, 'folder', 'inner.txt'), 'x');

  const res = await request(base, 'POST', '/_api/delete', { token, json: { paths: ['gone.txt', 'folder'] } });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.results.length, 2);
  assert.ok(!fs.existsSync(path.join(root, 'gone.txt')));
  assert.ok(!fs.existsSync(path.join(root, 'folder')));

  const rootDelete = await request(base, 'POST', '/_api/delete', { token, json: { paths: [''] } });
  assert.equal(rootDelete.status, 200);
  assert.equal(rootDelete.json.ok, false);
  assert.ok(fs.existsSync(root));
});

test('mkdir and rename survive traversal attempts', async (t) => {
  const { base, token } = await boot(t, { features: ALL_FEATURES });

  const cases = [
    { dir: '..', name: 'x' },
    { dir: '../outside', name: 'x' },
    { dir: '', name: '..' },
    { dir: '', name: '.' },
    { dir: '', name: 'a/b' },
    { dir: '', name: 'a\\b' },
    { dir: '', name: 'a\u0000b' },
    { dir: '', name: 'a'.repeat(256) },
    { dir: '/etc', name: 'x' },
  ];

  for (const body of cases) {
    const res = await request(base, 'POST', '/_api/mkdir', { token, json: body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }

  const rename = await request(base, 'POST', '/_api/rename', { token, json: { path: 'a.txt', name: 'a/b' } });
  assert.equal(rename.status, 400);

  const missing = await request(base, 'POST', '/_api/rename', { token, json: { path: '../x', name: 'y' } });
  assert.equal(missing.status, 404);
});

test('upload paths are checked before anything is written', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });

  const attempts = [
    '..%2Fx',
    '%2e%2e%2Fx',
    '%2Fetc%2Fpasswd',
    'a%00b',
    'dir%2F..%2Fx',
    'dir%2F',
  ];
  for (const attempt of attempts) {
    const res = await request(base, 'PUT', `/_api/upload?path=${attempt}`, { token, body: 'x' });
    assert.equal(res.status, 400, attempt);
  }
  assert.deepEqual(await names(root), []);
});

test('upload streams to disk, creates parents and numbers clashes', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES, all: true });

  const first = await request(base, 'PUT', '/_api/upload?path=nested%2Fdeep%2Fphoto.txt', { token, body: 'one' });
  assert.equal(first.status, 201);
  assert.equal(first.json.path, 'nested/deep/photo.txt');
  assert.equal(first.json.name, 'photo.txt');
  assert.equal(first.json.size, 3);
  assert.equal(fs.readFileSync(path.join(root, 'nested', 'deep', 'photo.txt'), 'utf8'), 'one');

  const second = await request(base, 'PUT', '/_api/upload?path=nested%2Fdeep%2Fphoto.txt', { token, body: 'two' });
  assert.equal(second.status, 201);
  assert.equal(second.json.path, 'nested/deep/photo (1).txt');

  const third = await request(base, 'PUT', '/_api/upload?path=nested%2Fdeep%2Fphoto.txt', { token, body: 'three' });
  assert.equal(third.json.path, 'nested/deep/photo (2).txt');

  const all = await names(path.join(root, 'nested', 'deep'));
  assert.ok(!all.some((name) => name.endsWith('.fileserve-part')));
});

test('upload accepts a ~20 MB body without buffering it as JSON', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  const big = Buffer.alloc(20 * 1024 * 1024, 7);

  const res = await request(base, 'PUT', '/_api/upload?path=big.bin', { token, body: big });
  assert.equal(res.status, 201);
  assert.equal(res.json.size, big.length);
  const st = fs.statSync(path.join(root, 'big.bin'));
  assert.equal(st.size, big.length);
});

test('wipe empties the folder but keeps the folder itself when allowed', async (t) => {
  const { base, token, root } = await boot(t, {
    features: { ...ALL_FEATURES, wipe: true },
  });
  fs.writeFileSync(path.join(root, 'one.txt'), 'x');
  fs.mkdirSync(path.join(root, 'two'));
  fs.writeFileSync(path.join(root, 'two', 'inner.txt'), 'x');

  const res = await request(base, 'POST', '/_api/wipe', {
    token,
    headers: { 'X-Confirm-Name': encodeURIComponent(path.basename(root)) },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.deepEqual(await names(root), []);

  const wrongName = await request(base, 'POST', '/_api/wipe', {
    token,
    headers: { 'X-Confirm-Name': 'not-the-name' },
  });
  assert.equal(wrongName.status, 400);
});

test('maxUpload refuses a large body with 413', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES, maxUpload: 8 });

  const res = await request(base, 'PUT', '/_api/upload?path=too-big.txt', {
    token,
    body: Buffer.alloc(64, 1),
  });
  assert.equal(res.status, 413);
  assert.deepEqual(await names(root), []);
});

test('an aborted upload leaves no part file behind', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });

  await abortedUpload(base, '/_api/upload?path=broken.bin', token);

  const clean = await waitFor(async () => {
    const list = await names(root);
    return !list.some((name) => name.endsWith('.fileserve-part')) && !list.includes('broken.bin');
  });
  assert.equal(clean, true, `leftovers: ${(await names(root)).join(', ')}`);
});

test('symbolic links are refused everywhere', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-outside-'));
  t.after(() => fsp.rm(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');

  symlink(outside, path.join(root, 'escape'));
  fs.writeFileSync(path.join(root, 'real.txt'), 'real');

  const del = await request(base, 'POST', '/_api/delete', { token, json: { paths: ['escape'] } });
  assert.equal(del.status, 200);
  assert.equal(del.json.ok, false);
  assert.ok(fs.existsSync(path.join(outside, 'secret.txt')));
  assert.ok(fs.lstatSync(path.join(root, 'escape')).isSymbolicLink());

  const upload = await request(base, 'PUT', '/_api/upload?path=escape%2Fnew.txt', { token, body: 'x' });
  assert.equal(upload.status, 400);
  assert.ok(!fs.existsSync(path.join(outside, 'new.txt')));

  const mkdir = await request(base, 'POST', '/_api/mkdir', { token, json: { dir: 'escape', name: 'new' } });
  assert.equal(mkdir.status, 400);
});

test('a folder cannot be moved inside itself', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  fs.mkdirSync(path.join(root, 'parent'));
  fs.mkdirSync(path.join(root, 'parent', 'child'));

  const res = await request(base, 'POST', '/_api/move', {
    token,
    json: { paths: ['parent'], dest: 'parent/child' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, false);
  assert.match(res.json.results[0].error, /itself/);
  assert.ok(fs.existsSync(path.join(root, 'parent', 'child')));
});

test('part files stay hidden from listing, search and direct access', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES, all: true });
  fs.writeFileSync(path.join(root, '.hidden.fileserve-part'), 'partial');
  fs.writeFileSync(path.join(root, 'visible.txt'), 'x');

  const list = await request(base, 'GET', '/_api/list?path=');
  assert.equal(list.status, 200);
  const listed = list.json.entries.map((entry) => entry.name);
  assert.ok(listed.includes('visible.txt'));
  assert.ok(!listed.some((name) => name.endsWith('.fileserve-part')));

  const search = await request(base, 'GET', '/_api/search?q=fileserve-part&path=');
  assert.equal(search.status, 200);
  assert.equal(search.json.entries.length, 0);

  const direct = await request(base, 'GET', '/.hidden.fileserve-part');
  assert.equal(direct.status, 404);
});

test('list response carries feature flags and created time', async (t) => {
  const { base, token, root } = await boot(t, { features: ALL_FEATURES });
  fs.writeFileSync(path.join(root, 'file.txt'), 'x');

  const res = await request(base, 'GET', '/_api/list?path=');
  const featureInfo = res.json.features;
  assert.equal(featureInfo.auth, false);
  assert.equal(featureInfo.user, null);
  assert.equal(featureInfo.features.upload, true);
  assert.equal(featureInfo.features.wipe, false);
  assert.equal(featureInfo.stop, true);

  const entry = res.json.entries.find((item) => item.name === 'file.txt');
  assert.ok(entry);
  assert.ok(entry.created === null || typeof entry.created === 'number');
});
