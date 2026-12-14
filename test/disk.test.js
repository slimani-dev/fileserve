import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { boot, request } from './helpers.js';

test('GET /_api/disk reports space for the served root', async (t) => {
  const server = await boot(t);
  const res = await request(server.base, 'GET', '/_api/disk');
  assert.equal(res.status, 200);

  const disk = res.json;
  for (const key of ['free', 'total', 'used']) assert.ok(key in disk, key);

  if (disk.total !== null) {
    assert.ok(Number.isFinite(disk.total) && disk.total > 0);
    assert.ok(Number.isFinite(disk.free) && disk.free >= 0);
    assert.ok(Number.isFinite(disk.used) && disk.used >= 0);
    assert.equal(disk.used, disk.total - disk.free);
  }
});

test('the root listing carries disk info, a subfolder does not', async (t) => {
  const server = await boot(t);
  fs.mkdirSync(path.join(server.root, 'sub'));

  const root = await request(server.base, 'GET', '/_api/list?path=');
  assert.ok('disk' in root.json.features);
  assert.equal(root.json.features.disk.used, root.json.features.disk.total - root.json.features.disk.free);

  const sub = await request(server.base, 'GET', '/_api/list?path=sub');
  assert.equal('disk' in sub.json.features, false);
});
