import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { abortedUpload, boot, request, startServer, waitFor } from './helpers.js';

const FEATURES = { upload: true, stop: true };

test('chunked upload resumes from the part offset and finalizes', async (t) => {
  const server = await boot(t, { features: FEATURES });
  const url = (offset) => `/_api/upload?path=chunk.bin&total=10&offset=${offset}`;

  const first = await request(server.base, 'PUT', url(0), { token: server.token, body: 'abcde' });
  assert.equal(first.status, 200);
  assert.equal(first.json.partial, true);
  assert.equal(first.json.received, 5);
  assert.equal(first.json.offset, 5);

  const part = path.join(server.root, '.chunk.bin.10.fileserve-part');
  assert.equal(fs.readFileSync(part, 'utf8'), 'abcde');

  const head = await request(server.base, 'HEAD', '/_api/upload?path=chunk.bin&total=10', {
    token: server.token,
  });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('upload-offset'), '5');

  const second = await request(server.base, 'PUT', url(5), { token: server.token, body: 'fghij' });
  assert.equal(second.status, 201);
  assert.equal(second.json.path, 'chunk.bin');
  assert.equal(second.json.size, 10);
  assert.equal(fs.readFileSync(path.join(server.root, 'chunk.bin'), 'utf8'), 'abcdefghij');
  assert.ok(!fs.existsSync(part));
});

test('a wrong offset is refused with the current size', async (t) => {
  const server = await boot(t, { features: FEATURES });
  await request(server.base, 'PUT', '/_api/upload?path=resume.bin&total=10&offset=0', {
    token: server.token,
    body: 'abc',
  });

  const wrong = await request(server.base, 'PUT', '/_api/upload?path=resume.bin&total=10&offset=1', {
    token: server.token,
    body: 'def',
  });
  assert.equal(wrong.status, 409);
  assert.equal(wrong.json.size, 3);
  assert.equal(wrong.headers.get('upload-offset'), '3');

  const content = fs.readFileSync(path.join(server.root, '.resume.bin.10.fileserve-part'), 'utf8');
  assert.equal(content, 'abc');
});

test('an aborted chunk leaves a resume point instead of losing the upload', async (t) => {
  const server = await boot(t, { features: FEATURES });
  const total = 200 * 1024;
  const declared = total;

  await abortedUpload(
    server.base,
    `/_api/upload?path=drop.bin&total=${total}&offset=0`,
    server.token,
    declared,
  );

  const head = await request(server.base, 'HEAD', `/_api/upload?path=drop.bin&total=${total}`, {
    token: server.token,
  });
  assert.equal(head.status, 200);
  const offset = Number(head.headers.get('upload-offset'));
  assert.ok(offset > 0 && offset < total, `offset ${offset}`);

  const rest = await request(server.base, 'PUT', `/_api/upload?path=drop.bin&total=${total}&offset=${offset}`, {
    token: server.token,
    body: Buffer.alloc(total - offset),
  });
  assert.equal(rest.status, 201);
  assert.equal(fs.statSync(path.join(server.root, 'drop.bin')).size, total);
});

test('a completed chunked upload numbers name clashes', async (t) => {
  const server = await boot(t, { features: FEATURES });
  fs.writeFileSync(path.join(server.root, 'same.bin'), 'old');

  const res = await request(server.base, 'PUT', '/_api/upload?path=same.bin&total=3&offset=0', {
    token: server.token,
    body: 'new',
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.path, 'same (1).bin');
  assert.equal(fs.readFileSync(path.join(server.root, 'same.bin'), 'utf8'), 'old');
  assert.equal(fs.readFileSync(path.join(server.root, 'same (1).bin'), 'utf8'), 'new');
});

test('HEAD without a total and bad totals are clear errors', async (t) => {
  const server = await boot(t, { features: FEATURES });
  const head = await request(server.base, 'HEAD', '/_api/upload?path=x.bin', { token: server.token });
  assert.equal(head.status, 400);

  const bad = await request(server.base, 'PUT', '/_api/upload?path=x.bin&total=0&offset=0', {
    token: server.token,
    body: 'x',
  });
  assert.equal(bad.status, 400);
});

test('stale part files are swept at startup, fresh ones stay', async (t) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-sweep-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const old = path.join(root, '.old.bin.10.fileserve-part');
  const fresh = path.join(root, '.fresh.bin.10.fileserve-part');
  fs.writeFileSync(old, 'old');
  fs.writeFileSync(fresh, 'fresh');
  const past = new Date(Date.now() - 25 * 60 * 60 * 1000);
  fs.utimesSync(old, past, past);

  const server = await startServer(root, { features: FEATURES });
  t.after(() => server.close());
  assert.equal(await waitFor(() => !fs.existsSync(old)), true);
  assert.equal(fs.existsSync(fresh), true);
});

test('part files stay hidden from listings during a chunked upload', async (t) => {
  const server = await boot(t, { features: FEATURES, all: true });
  await request(server.base, 'PUT', '/_api/upload?path=hidden.bin&total=10&offset=0', {
    token: server.token,
    body: 'abc',
  });
  const list = await request(server.base, 'GET', '/_api/list?path=');
  assert.ok(!list.json.entries.some((entry) => entry.name.includes('fileserve-part')));
});
