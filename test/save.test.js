import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { boot, names, request } from './helpers.js';

const EDIT_FEATURES = {
  upload: true,
  mkdir: true,
  rename: true,
  copy: true,
  move: true,
  delete: true,
  edit: true,
  share: false,
  stop: true,
  wipe: false,
};

async function editServer(t, options = {}) {
  const server = await boot(t, { features: EDIT_FEATURES, ...options });
  fs.writeFileSync(path.join(server.root, 'note.txt'), 'hello\n');
  return server;
}

async function save(server, body, extra = {}) {
  return request(server.base, 'POST', '/_api/save', {
    token: server.token,
    json: body,
    ...extra,
  });
}

test('GET /_api/text exposes mtime and full content up to 5 MB', async (t) => {
  const server = await editServer(t);
  const big = 'x'.repeat(600 * 1024);
  fs.writeFileSync(path.join(server.root, 'big.txt'), big);

  const normal = await request(server.base, 'GET', '/_api/text?path=big.txt');
  assert.equal(normal.status, 200);
  assert.equal(normal.headers.get('x-truncated'), 'true');
  assert.equal(normal.text.length, 512 * 1024);
  assert.ok(Number(normal.headers.get('x-mtime')) > 0);
  assert.equal(Number(normal.headers.get('x-size')), Buffer.byteLength(big));

  const full = await request(server.base, 'GET', '/_api/text?path=big.txt&full=1');
  assert.equal(full.headers.get('x-truncated'), 'false');
  assert.equal(full.text.length, big.length);
});

test('save writes atomically, preserves the mode and returns the new mtime', async (t) => {
  const server = await editServer(t);
  const file = path.join(server.root, 'note.txt');
  fs.chmodSync(file, 0o640);

  const read = await request(server.base, 'GET', '/_api/text?path=note.txt');
  const mtime = Number(read.headers.get('x-mtime'));

  const res = await save(server, { path: 'note.txt', content: 'changed\n', mtime });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.path, 'note.txt');
  assert.equal(res.json.size, 8);
  assert.equal(fs.readFileSync(file, 'utf8'), 'changed\n');
  assert.equal(fs.statSync(file).mode & 0o777, 0o640);
  assert.ok(!(await names(server.root)).some((name) => name.endsWith('.fileserve-part')));
  assert.ok(res.json.mtime >= mtime);
});

test('save refuses a stale mtime with the current one (409)', async (t) => {
  const server = await editServer(t);
  const read = await request(server.base, 'GET', '/_api/text?path=note.txt');
  const current = Number(read.headers.get('x-mtime'));

  const res = await save(server, { path: 'note.txt', content: 'stale', mtime: 1 });
  assert.equal(res.status, 409);
  assert.equal(res.json.error.includes('changed on disk'), true);
  assert.equal(Math.round(res.json.mtime), Math.round(current));

  const missing = await save(server, { path: 'note.txt', content: 'no mtime' });
  assert.equal(missing.status, 409);
  assert.equal(fs.readFileSync(path.join(server.root, 'note.txt'), 'utf8'), 'hello\n');
});

test('save enforces the 5 MB cap and refuses binary files', async (t) => {
  const server = await editServer(t);
  const read = await request(server.base, 'GET', '/_api/text?path=note.txt');
  const mtime = Number(read.headers.get('x-mtime'));

  const tooBig = await save(server, {
    path: 'note.txt',
    content: 'x'.repeat(5 * 1024 * 1024 + 1),
    mtime,
  });
  assert.equal(tooBig.status, 413);
  assert.equal(fs.readFileSync(path.join(server.root, 'note.txt'), 'utf8'), 'hello\n');

  fs.writeFileSync(path.join(server.root, 'image.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const binary = await save(server, { path: 'image.png', content: 'text?', mtime: Date.now() });
  assert.equal(binary.status, 415);
  assert.equal(fs.readFileSync(path.join(server.root, 'image.png')).length, 4);
});

test('save requires the edit feature and a valid token', async (t) => {
  const server = await boot(t); // read-only defaults
  fs.writeFileSync(path.join(server.root, 'note.txt'), 'hello');
  const read = await request(server.base, 'GET', '/_api/text?path=note.txt');
  const mtime = Number(read.headers.get('x-mtime'));

  const off = await save(server, { path: 'note.txt', content: 'x', mtime });
  assert.equal(off.status, 403);

  const noToken = await request(server.base, 'POST', '/_api/save', {
    json: { path: 'note.txt', content: 'x', mtime },
  });
  assert.equal(noToken.status, 403);
});

test('save can create a text file, numbering a name clash', async (t) => {
  const server = await editServer(t);

  const first = await save(server, { path: 'new dir/readme.md', content: '# one', create: true });
  assert.equal(first.status, 201);
  assert.equal(first.json.created, true);
  assert.equal(first.json.path, 'new dir/readme.md');
  assert.equal(fs.readFileSync(path.join(server.root, 'new dir', 'readme.md'), 'utf8'), '# one');

  const second = await save(server, { path: 'new dir/readme.md', content: '# two', create: true });
  assert.equal(second.status, 201);
  assert.equal(second.json.path, 'new dir/readme (1).md');

  const binary = await save(server, { path: 'new dir/picture.png', content: 'x', create: true });
  assert.equal(binary.status, 415);
});

test('save refuses paths that escape the root or go through a symlink', async (t) => {
  const server = await editServer(t);
  const read = await request(server.base, 'GET', '/_api/text?path=note.txt');
  const mtime = Number(read.headers.get('x-mtime'));

  const traversal = await save(server, { path: '../outside.txt', content: 'x', mtime });
  assert.equal(traversal.status, 400);

  const outsideDir = await fsp.mkdtemp(path.join((await import('node:os')).tmpdir(), 'fileserve-save-out-'));
  t.after(() => fsp.rm(outsideDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'secret');
  fs.symlinkSync(path.join(outsideDir, 'secret.txt'), path.join(server.root, 'link.txt'));

  const link = await save(server, { path: 'link.txt', content: 'x', mtime });
  assert.equal(link.status, 404);
  assert.equal(fs.readFileSync(path.join(outsideDir, 'secret.txt'), 'utf8'), 'secret');
});
