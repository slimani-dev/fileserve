import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { hashPassword } from '../lib/auth.js';
import { createMemoryStore, createShareStore, createSqliteStore } from '../lib/shares.js';
import { ALL_FEATURES, boot, makeRoot, request, startServer } from './helpers.js';

const SHARE_FEATURES = { ...ALL_FEATURES, share: true };

let sqliteAvailable = true;
try {
  await import('node:sqlite');
} catch {
  sqliteAvailable = false;
}

async function setup(t, extra = {}) {
  const server = await boot(t, { features: SHARE_FEATURES, ...extra });
  fs.mkdirSync(path.join(server.root, 'photos'));
  fs.writeFileSync(path.join(server.root, 'photos', 'a.txt'), 'hello');
  fs.writeFileSync(path.join(server.root, 'photos', 'note.md'), '# note');
  fs.writeFileSync(path.join(server.root, 'photos', 'page.html'), '<h1>hi</h1>');
  fs.writeFileSync(path.join(server.root, 'photos', 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  fs.writeFileSync(path.join(server.root, 'secret.txt'), 'outside');
  return server;
}

async function createShare(server, body) {
  const res = await request(server.base, 'POST', '/_api/share', { token: server.token, json: body });
  assert.equal(res.status, 201, res.text);
  return res.json;
}

function sharePath(server, id, suffix = '') {
  return `/s/${id}${suffix}`;
}

test('create, list and revoke a share', async (t) => {
  const server = await setup(t);
  const before = Date.now();
  const share = await createShare(server, { path: 'photos', expiry: '1h' });

  assert.match(share.id, /^[A-Za-z0-9_-]{20,24}$/);
  assert.ok(share.url.startsWith(`${server.base}/s/${share.id}`));
  assert.ok(share.expiresAt >= before + 60 * 60 * 1000 - 5000);
  assert.ok(share.expiresAt <= Date.now() + 60 * 60 * 1000 + 5000);

  const list = await request(server.base, 'GET', '/_api/shares');
  assert.equal(list.status, 200);
  assert.equal(list.json.shares.length, 1);
  const listed = list.json.shares[0];
  assert.equal(listed.id, share.id);
  assert.equal(listed.path, 'photos');
  assert.equal(listed.dir, true);
  assert.equal(listed.hasPassword, false);
  assert.equal('passwordHash' in listed, false);

  const page = await request(server.base, 'GET', sharePath(server, share.id));
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(page.headers.get('x-robots-tag'), 'noindex');
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.ok(page.text.includes('"state":"ok"'));
  assert.ok(page.text.includes('"name":"photos"'));
  assert.ok(!page.text.includes(path.basename(server.root)));

  const listing = await request(server.base, 'GET', sharePath(server, share.id, '/_api/list?path='));
  assert.equal(listing.status, 200);
  assert.equal(listing.json.root.name, 'photos');
  assert.deepEqual(listing.json.crumbs, [{ name: 'photos', path: '' }]);
  assert.ok(listing.json.entries.some((entry) => entry.name === 'a.txt'));

  const file = await request(server.base, 'GET', sharePath(server, share.id, '/f/a.txt'));
  assert.equal(file.status, 200);
  assert.equal(file.text, 'hello');

  const download = await request(server.base, 'GET', sharePath(server, share.id, '/f/a.txt?download=1'));
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /attachment/);

  const text = await request(server.base, 'GET', sharePath(server, share.id, '/_api/text?path=note.md'));
  assert.equal(text.status, 200);
  assert.equal(text.text, '# note');

  const revoke = await request(server.base, 'POST', '/_api/share/revoke', {
    token: server.token,
    json: { id: share.id },
  });
  assert.equal(revoke.status, 200);

  const gone = await request(server.base, 'GET', sharePath(server, share.id));
  assert.equal(gone.status, 404);

  const after = await request(server.base, 'GET', '/_api/shares');
  assert.equal(after.json.shares.length, 0);
});

test('feature off refuses the share API', async (t) => {
  const server = await boot(t);
  const create = await request(server.base, 'POST', '/_api/share', {
    token: server.token,
    json: { path: 'x' },
  });
  assert.equal(create.status, 403);

  const list = await request(server.base, 'GET', '/_api/shares');
  assert.equal(list.status, 403);

  const revoke = await request(server.base, 'POST', '/_api/share/revoke', {
    token: server.token,
    json: { id: 'aaaaaaaaaaaaaaaaaaaaaa' },
  });
  assert.equal(revoke.status, 403);
});

test('the share URL uses publicUrl and features report it', async (t) => {
  const server = await setup(t, { publicUrl: 'https://files.example.com/' });
  const share = await createShare(server, { path: 'photos' });
  assert.equal(share.url, `https://files.example.com/s/${share.id}`);

  const list = await request(server.base, 'GET', '/_api/list?path=');
  assert.equal(list.json.features.publicUrl, 'https://files.example.com');
  assert.equal(list.json.features.shareStore, 'memory');
  assert.equal(list.json.features.features.share, true);
});

test('expiry defaults to the configured value and expired shares are 410', async (t) => {
  const server = await setup(t, { shares: { store: 'memory', defaultExpiry: '1h' } });
  const before = Date.now();
  const share = await createShare(server, { path: 'photos' });
  assert.ok(share.expiresAt >= before + 60 * 60 * 1000 - 5000);

  await server.app.ready;
  const expired = server.app.shareStore.create({
    path: 'photos',
    dir: true,
    expiresAt: Date.now() - 1000,
  });

  const page = await request(server.base, 'GET', sharePath(server, expired.id));
  assert.equal(page.status, 410);
  assert.ok(!page.text.includes(path.basename(server.root)));

  const api = await request(server.base, 'GET', sharePath(server, expired.id, '/_api/list?path='));
  assert.equal(api.status, 410);

  server.app.shareStore.sweep();
  assert.equal(server.app.shareStore.get(expired.id), null);
});

test('memory shares do not survive a new app', async (t) => {
  const server = await setup(t);
  await server.app.ready;
  const share = server.app.shareStore.create({ path: 'photos', dir: true });

  const second = await boot(t, { features: SHARE_FEATURES, shares: { store: 'memory' } });
  await second.app.ready;
  assert.equal(second.app.shareStore.get(share.id), null);
});

test('sqlite store persists across apps and enforces its mode', { skip: sqliteAvailable ? false : 'node:sqlite unavailable' }, async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-sqlite-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const dbFile = path.join(dir, 'shares.db');

  const root = await makeRoot();
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'photos'));
  fs.writeFileSync(path.join(root, 'photos', 'a.txt'), 'hello');

  const shares = { store: 'sqlite', path: dbFile };
  const first = await startServer(root, { features: SHARE_FEATURES, shares });
  t.after(() => first.close());
  await first.app.ready;
  assert.equal(first.app.shareStoreKind, 'sqlite');
  assert.equal(first.app.shareStore.file, dbFile);
  assert.equal(fs.statSync(dbFile).mode & 0o777, 0o600);

  const share = await createShare(first, { path: 'photos' });

  const second = await startServer(root, { features: SHARE_FEATURES, shares });
  t.after(() => second.close());
  await second.app.ready;
  assert.equal(second.app.shareStoreKind, 'sqlite');
  const stored = second.app.shareStore.get(share.id);
  assert.ok(stored);
  assert.equal(stored.path, 'photos');

  const page = await request(second.base, 'GET', sharePath(second, share.id));
  assert.equal(page.status, 200);

  const revoke = await request(second.base, 'POST', '/_api/share/revoke', {
    token: second.token,
    json: { id: share.id },
  });
  assert.equal(revoke.status, 200);
  assert.equal(second.app.shareStore.get(share.id), null);
});

test('sqlite failures fall back to memory with a warning', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-sqlite-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const blocker = path.join(dir, 'blocker');
  fs.writeFileSync(blocker, 'not a folder');

  const warnings = [];
  const store = await createShareStore(
    { store: 'sqlite', path: path.join(blocker, 'shares.db') },
    { onWarn: (message) => warnings.push(message) },
  );
  t.after(() => store.close());

  assert.equal(store.kind, 'memory');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /using memory instead/);
});

test('createMemoryStore sweeps expired shares', () => {
  const store = createMemoryStore();
  try {
    const gone = store.create({ path: 'a', dir: false, expiresAt: Date.now() - 1 });
    const stay = store.create({ path: 'b', dir: true, expiresAt: null });
    assert.equal(store.sweep(), 1);
    assert.equal(store.get(gone.id), null);
    assert.equal(store.get(stay.id).path, 'b');
    assert.equal(store.list().length, 1);
    store.revoke(stay.id);
    assert.equal(store.list().length, 0);
  } finally {
    store.close();
  }
});

test('createSqliteStore sweeps expired shares', { skip: sqliteAvailable ? false : 'node:sqlite unavailable' }, async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-sqlite-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const store = await createSqliteStore(path.join(dir, 'shares.db'));
  try {
    const gone = store.create({ path: 'a', dir: false, expiresAt: Date.now() - 1 });
    const stay = store.create({ path: 'b', dir: true, expiresAt: null });
    assert.equal(store.sweep(), 1);
    assert.equal(store.get(gone.id), null);
    assert.equal(store.get(stay.id).path, 'b');
    assert.equal(store.list().length, 1);
    store.revoke(stay.id);
    assert.equal(store.list().length, 0);
  } finally {
    store.close();
  }
});

test('password: locked page, throttled wrong attempts, working cookie', async (t) => {
  const server = await setup(t);
  const share = await createShare(server, { path: 'photos', password: 'pw123' });

  assert.equal(share.expiresAt > 0, true);

  const page = await request(server.base, 'GET', sharePath(server, share.id));
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('"state":"locked"'));

  const list = await request(server.base, 'GET', sharePath(server, share.id, '/_api/list?path='));
  assert.equal(list.status, 401);

  for (let i = 0; i < 5; i += 1) {
    const wrong = await request(server.base, 'POST', sharePath(server, share.id, '/_unlock'), {
      json: { password: 'nope' },
    });
    assert.equal(wrong.status, 401, `attempt ${i + 1}`);
  }

  const locked = await request(server.base, 'POST', sharePath(server, share.id, '/_unlock'), {
    json: { password: 'pw123' },
  });
  assert.equal(locked.status, 429);
});

test('password cookies are bound to their share', async (t) => {
  const server = await setup(t);
  const a = await createShare(server, { path: 'photos', password: 'pw-a' });
  const b = await createShare(server, { path: 'photos', password: 'pw-b' });

  const unlock = await request(server.base, 'POST', sharePath(server, a.id, '/_unlock'), {
    json: { password: 'pw-a' },
  });
  assert.equal(unlock.status, 200);
  const setCookie = unlock.headers.get('set-cookie');
  assert.match(setCookie, new RegExp(`fs_share_${a.id}=`));
  assert.match(setCookie, new RegExp(`Path=/s/${a.id}`));
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  const cookie = setCookie.split(';')[0];

  const own = await request(server.base, 'GET', sharePath(server, a.id, '/_api/list?path='), {
    headers: { Cookie: cookie },
  });
  assert.equal(own.status, 200);

  const other = await request(server.base, 'GET', sharePath(server, b.id, '/_api/list?path='), {
    headers: { Cookie: cookie },
  });
  assert.equal(other.status, 401);

  const tampered = `${cookie.slice(0, -1)}${cookie.endsWith('A') ? 'B' : 'A'}`;
  const rejected = await request(server.base, 'GET', sharePath(server, a.id, '/_api/list?path='), {
    headers: { Cookie: tampered },
  });
  assert.equal(rejected.status, 401);

  const page = await request(server.base, 'GET', sharePath(server, a.id), {
    headers: { Cookie: cookie },
  });
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('"state":"ok"'));
});

test('share page and its assets are public while main auth is on', async (t) => {
  const passwordHash = await hashPassword('admin-pw');
  const server = await boot(t, {
    features: SHARE_FEATURES,
    auth: { username: 'admin', passwordHash, secret: 'share-auth-secret' },
  });
  fs.mkdirSync(path.join(server.root, 'photos'));
  fs.writeFileSync(path.join(server.root, 'photos', 'a.txt'), 'hello');
  await server.app.ready;
  const share = server.app.shareStore.create({ path: 'photos', dir: true });

  const page = await request(server.base, 'GET', sharePath(server, share.id));
  assert.equal(page.status, 200);

  const listing = await request(server.base, 'GET', sharePath(server, share.id, '/_api/list?path='));
  assert.equal(listing.status, 200);
  assert.equal(listing.json.features.auth, undefined);

  const style = await request(server.base, 'GET', '/_app/style.css');
  assert.equal(style.status, 200);
  const script = await request(server.base, 'GET', '/_app/share.js');
  assert.equal(script.status, 200);
  const mainScript = await request(server.base, 'GET', '/_app/app.js');
  assert.equal(mainScript.status, 401);

  const rootPage = await request(server.base, 'GET', '/', { headers: { Accept: 'text/html' } });
  assert.equal(rootPage.status, 302);
});

test('share paths are scoped to the shared folder', async (t) => {
  const server = await setup(t);
  const share = await createShare(server, { path: 'photos' });
  const basePath = sharePath(server, share.id);

  const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-outside-'));
  t.after(() => fsp.rm(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, 'leak.txt'), 'leak');
  fs.symlinkSync(outside, path.join(server.root, 'photos', 'escape'));

  const attempts = [
    `${basePath}/_api/list?path=..`,
    `${basePath}/_api/list?path=%2e%2e`,
    `${basePath}/_api/list?path=%2Fetc%2Fpasswd`,
    `${basePath}/_api/list?path=..%2Fsecret.txt`,
    `${basePath}/f/%2e%2e/secret.txt`,
    `${basePath}/f/..%2Fsecret.txt`,
    `${basePath}/f/escape/leak.txt`,
  ];
  for (const attempt of attempts) {
    const res = await request(server.base, 'GET', attempt);
    assert.equal(res.status, 404, attempt);
  }

  const list = await request(server.base, 'GET', `${basePath}/_api/list?path=`);
  assert.ok(!list.json.entries.some((entry) => entry.name === 'escape'));

  const rootPath = await request(server.base, 'POST', '/_api/share', {
    token: server.token,
    json: { path: '' },
  });
  assert.equal(rootPath.status, 400);
});

test('file shares expose only that file', async (t) => {
  const server = await setup(t);
  const share = await createShare(server, { path: 'photos/a.txt' });
  const basePath = sharePath(server, share.id);
  assert.equal(share.url.endsWith(`/s/${share.id}`), true);

  const page = await request(server.base, 'GET', basePath);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('"dir":false'));

  const own = await request(server.base, 'GET', `${basePath}/f`);
  assert.equal(own.status, 200);
  assert.equal(own.text, 'hello');

  const sibling = await request(server.base, 'GET', `${basePath}/f/note.md`);
  assert.equal(sibling.status, 404);

  const siblingText = await request(server.base, 'GET', `${basePath}/_api/text?path=note.md`);
  assert.equal(siblingText.status, 404);

  const listing = await request(server.base, 'GET', `${basePath}/_api/list?path=`);
  assert.equal(listing.status, 404);

  const outside = await request(server.base, 'GET', `${basePath}/f/../secret.txt`);
  assert.equal(outside.status, 404);
});

test('share routes never reach privileged APIs', async (t) => {
  const server = await setup(t);
  const share = await createShare(server, { path: 'photos' });
  const basePath = sharePath(server, share.id);

  const attempts = [
    ['POST', `${basePath}/_api/stop`],
    ['POST', `${basePath}/_api/wipe`],
    ['POST', `${basePath}/_api/share`],
    ['POST', `${basePath}/_api/delete`],
    ['POST', `${basePath}/_api/upload`],
    ['GET', `${basePath}/_api/search?q=x`],
    ['GET', `${basePath}/_api/icon?kind=text`],
    ['GET', `${basePath}/_api/health`],
  ];
  for (const [method, url] of attempts) {
    const res = await request(server.base, method, url);
    assert.ok(res.status === 404 || res.status === 405, `${method} ${url} → ${res.status}`);
  }

  assert.equal(server.app.stopping, false);
  assert.ok(fs.existsSync(path.join(server.root, 'photos', 'a.txt')));
  assert.ok(fs.existsSync(path.join(server.root, 'secret.txt')));
});

test('HTML and SVG in a share still get the sandbox CSP', async (t) => {
  const server = await setup(t);
  const share = await createShare(server, { path: 'photos' });

  for (const name of ['page.html', 'icon.svg']) {
    const res = await request(server.base, 'GET', sharePath(server, share.id, `/f/${name}`));
    assert.equal(res.status, 200, name);
    assert.match(res.headers.get('content-security-policy'), /^sandbox/);
  }
});

test('Secure share cookie with trustProxy and X-Forwarded-Proto', async (t) => {
  const server = await setup(t, { trustProxy: true });
  const share = await createShare(server, { path: 'photos', password: 'pw123' });

  const unlock = await request(server.base, 'POST', sharePath(server, share.id, '/_unlock'), {
    json: { password: 'pw123' },
    headers: { 'X-Forwarded-Proto': 'https' },
  });
  assert.equal(unlock.status, 200);
  assert.match(unlock.headers.get('set-cookie'), /Secure/);
});
