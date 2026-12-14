import test from 'node:test';
import assert from 'node:assert/strict';

import { hashPassword } from '../lib/auth.js';
import { boot, request } from './helpers.js';

test('a proxy header authenticates only when trustProxy is on', async (t) => {
  const server = await boot(t, {
    trustProxy: true,
    auth: { username: '', passwordHash: '', secret: 'proxy-secret', proxyHeader: 'Remote-User' },
  });

  const anonymous = await request(server.base, 'GET', '/_api/list?path=');
  assert.equal(anonymous.status, 401);

  const authed = await request(server.base, 'GET', '/_api/list?path=', {
    headers: { 'Remote-User': 'alice' },
  });
  assert.equal(authed.status, 200);
  assert.equal(authed.json.features.auth, true);
  assert.equal(authed.json.features.user, 'alice');

  const tooLong = await request(server.base, 'GET', '/_api/list?path=', {
    headers: { 'Remote-User': 'x'.repeat(129) },
  });
  assert.equal(tooLong.status, 401);

  const empty = await request(server.base, 'GET', '/_api/list?path=', {
    headers: { 'Remote-User': '   ' },
  });
  assert.equal(empty.status, 401);
});

test('the proxy header is ignored without trustProxy and a warning is printed', async (t) => {
  const warnings = [];
  const server = await boot(t, {
    trustProxy: false,
    onWarn: (message) => warnings.push(message),
    auth: { username: '', passwordHash: '', secret: 'proxy-secret', proxyHeader: 'Remote-User' },
  });

  const res = await request(server.base, 'GET', '/_api/list?path=', {
    headers: { 'Remote-User': 'alice' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.features.user, null);
  assert.equal(warnings.some((message) => message.includes('trustProxy')), true);
});

test('proxy auth coexists with password auth', async (t) => {
  const passwordHash = await hashPassword('secret123');
  const server = await boot(t, {
    trustProxy: true,
    auth: {
      username: 'admin',
      passwordHash,
      secret: 'both-secret',
      proxyHeader: 'Remote-User',
    },
  });

  const anonymous = await request(server.base, 'GET', '/_api/list?path=');
  assert.equal(anonymous.status, 401);

  const proxy = await request(server.base, 'GET', '/_api/list?path=', {
    headers: { 'Remote-User': 'bob' },
  });
  assert.equal(proxy.status, 200);
  assert.equal(proxy.json.features.user, 'bob');

  const login = await request(server.base, 'POST', '/_api/login', {
    json: { username: 'admin', password: 'secret123' },
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const cookieList = await request(server.base, 'GET', '/_api/list?path=', {
    headers: { Cookie: cookie },
  });
  assert.equal(cookieList.status, 200);
  assert.equal(cookieList.json.features.user, 'admin');
});

test('proxy-only login page explains the proxy', async (t) => {
  const server = await boot(t, {
    trustProxy: true,
    auth: { username: '', passwordHash: '', secret: 'proxy-secret', proxyHeader: 'Remote-User' },
  });
  const page = await request(server.base, 'GET', '/_login');
  assert.equal(page.status, 401);
  assert.match(page.text, /protected by your proxy/);
});
