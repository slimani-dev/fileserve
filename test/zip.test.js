import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { centralHeader, crc32Update, endRecords, methodFor } from '../lib/zip.js';
import { boot, request } from './helpers.js';

const FEATURES = { share: true, stop: true };

function commandExists(command, args = ['--version']) {
  try {
    execFileSync(command, args, { stdio: 'ignore' });
    return true;
  } catch (err) {
    return err.code !== 'ENOENT';
  }
}

const hasUnzip = commandExists('unzip', ['-v']);
const hasPythonZipfile = commandExists('python3', ['-m', 'zipfile', '--help']);

async function setup(t, options = {}) {
  const server = await boot(t, { features: FEATURES, ...options });
  fs.mkdirSync(path.join(server.root, 'docs'));
  fs.mkdirSync(path.join(server.root, 'docs', 'empty'));
  fs.writeFileSync(path.join(server.root, 'docs', 'a.txt'), 'hello\n');
  fs.writeFileSync(path.join(server.root, 'docs', 'héllo wörld.txt'), 'unicode\n');
  fs.writeFileSync(path.join(server.root, 'docs', '.hidden.txt'), 'hidden\n');
  fs.writeFileSync(path.join(server.root, 'docs', 'photo.jpg'), Buffer.alloc(256, 1));
  fs.writeFileSync(path.join(server.root, 'docs', '.stale.fileserve-part'), 'part');
  const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-zip-out-'));
  t.after(() => fsp.rm(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret\n');
  fs.symlinkSync(outside, path.join(server.root, 'docs', 'escape'));
  return server;
}

async function fetchZip(url) {
  const res = await fetch(url);
  const buffer = Buffer.from(await res.arrayBuffer());
  return { res, buffer };
}

function zipNames(buffer) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  assert.notEqual(eocd, -1, 'EOCD not found');
  const count = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const names = [];
  let offset = cdOffset;
  for (let i = 0; i < count; i += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
    const flags = buffer.readUInt16LE(offset + 8);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    names.push({
      name: buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'),
      utf8: Boolean(flags & 0x0800),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

async function writeZip(t, buffer, name = 'test.zip') {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-zipcheck-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, name);
  fs.writeFileSync(file, buffer);
  return file;
}

test('zip streams a valid archive with unicode names and no hidden/symlink/part files', async (t) => {
  const server = await setup(t);
  const { res, buffer } = await fetchZip(`${server.base}/_api/zip?paths=docs`);

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/zip');
  assert.match(res.headers.get('content-disposition'), /docs\.zip/);
  assert.equal(buffer.readUInt32LE(0), 0x04034b50);

  const names = zipNames(buffer);
  const listed = names.map((entry) => entry.name);
  assert.ok(listed.includes('docs/a.txt'));
  assert.ok(listed.includes('docs/héllo wörld.txt'));
  assert.ok(listed.includes('docs/empty/'));
  assert.ok(!listed.includes('docs/.hidden.txt'));
  assert.ok(!listed.some((name) => name.includes('escape')));
  assert.ok(!listed.some((name) => name.endsWith('.fileserve-part')));
  assert.equal(names.find((entry) => entry.name.includes('héllo')).utf8, true);

  const file = await writeZip(t, buffer);
  if (hasUnzip) {
    const out = execFileSync('unzip', ['-t', file], { encoding: 'utf8' });
    assert.match(out, /No errors detected/);
  }
  if (hasPythonZipfile) {
    execFileSync('python3', ['-m', 'zipfile', '-t', file], { stdio: 'ignore' });
  }
});

test('zip accepts repeated paths, POST bodies and multiple items naming', async (t) => {
  const server = await setup(t);
  const multi = await fetchZip(`${server.base}/_api/zip?paths=docs/a.txt&paths=docs/empty`);
  assert.equal(multi.res.status, 200);
  assert.match(multi.res.headers.get('content-disposition'), new RegExp(`${path.basename(server.root)}-2-items\\.zip`));
  const names = zipNames(multi.buffer).map((entry) => entry.name);
  assert.deepEqual(names.sort(), ['a.txt', 'empty/']);

  const post = await fetch(`${server.base}/_api/zip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Fileserve-Token': server.token },
    body: JSON.stringify({ paths: ['docs'] }),
  });
  assert.equal(post.status, 200);
  const buffer = Buffer.from(await post.arrayBuffer());
  assert.ok(zipNames(buffer).some((entry) => entry.name === 'docs/a.txt'));
});

test('zip honors --all for hidden files', async (t) => {
  const server = await setup(t, { all: true });
  const { buffer } = await fetchZip(`${server.base}/_api/zip?paths=docs`);
  const names = zipNames(buffer).map((entry) => entry.name);
  assert.ok(names.includes('docs/.hidden.txt'));
  assert.ok(!names.some((name) => name.endsWith('.fileserve-part')));
});

test('zip is available on share links and stays inside the share', async (t) => {
  const server = await setup(t);
  fs.writeFileSync(path.join(server.root, 'outside.txt'), 'outside');
  const share = await request(server.base, 'POST', '/_api/share', {
    token: server.token,
    json: { path: 'docs' },
  });
  assert.equal(share.status, 201);

  const { res, buffer } = await fetchZip(`${server.base}/s/${share.json.id}/zip`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /docs\.zip/);
  const names = zipNames(buffer).map((entry) => entry.name);
  assert.ok(names.includes('docs/a.txt'));
  assert.ok(!names.includes('outside.txt'));

  const scoped = await fetchZip(`${server.base}/s/${share.json.id}/zip?paths=a.txt`);
  assert.equal(scoped.res.status, 200);
  assert.deepEqual(zipNames(scoped.buffer).map((entry) => entry.name), ['a.txt']);

  const escape = await fetchZip(`${server.base}/s/${share.json.id}/zip?paths=%2e%2e/outside.txt`);
  assert.equal(escape.res.status, 404);
});

test('zip64 records are emitted for huge sizes and entry counts', () => {
  const fiveGb = 5 * 1024 ** 3;
  const record = centralHeader({
    name: 'big.bin',
    crc: 1,
    compressedSize: fiveGb,
    uncompressedSize: fiveGb,
    offset: 6 * 1024 ** 3,
    method: 0,
    dosTime: 0,
    dosDate: 0,
  });

  assert.equal(record.readUInt16LE(6), 45);
  assert.equal(record.readUInt32LE(20), 0xffffffff);
  assert.equal(record.readUInt32LE(24), 0xffffffff);
  assert.equal(record.readUInt32LE(42), 0xffffffff);

  const nameLength = record.readUInt16LE(28);
  const extraStart = 46 + nameLength;
  assert.equal(record.readUInt16LE(extraStart), 0x0001);
  assert.equal(record.readUInt16LE(extraStart + 2), 24);
  assert.equal(Number(record.readBigUInt64LE(extraStart + 4)), fiveGb);
  assert.equal(Number(record.readBigUInt64LE(extraStart + 12)), fiveGb);
  assert.equal(Number(record.readBigUInt64LE(extraStart + 20)), 6 * 1024 ** 3);

  const end = endRecords({ count: 70000, cdSize: 100, cdOffset: fiveGb });
  assert.equal(end.readUInt32LE(0), 0x06064b50);
  assert.equal(end.readUInt32LE(56), 0x07064b50);
  assert.equal(Number(end.readBigUInt64LE(64)), fiveGb + 100);
  const eocd = 76;
  assert.equal(end.readUInt32LE(eocd), 0x06054b50);
  assert.equal(end.readUInt16LE(eocd + 8), 0xffff);
  assert.equal(end.readUInt16LE(eocd + 10), 0xffff);
});

test('crc32 and compression method choices', () => {
  assert.equal(crc32Update(0, Buffer.from('123456789')), 0xcbf43926);
  assert.equal(methodFor('notes.txt'), 8);
  assert.equal(methodFor('photo.jpg'), 0);
  assert.equal(methodFor('clip.mp4'), 0);
  assert.equal(methodFor('archive.zip'), 0);
});
