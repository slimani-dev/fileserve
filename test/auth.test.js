import test from 'node:test';
import assert from 'node:assert/strict';

import { SESSION_TTL_MS, createSession, hashPassword } from '../lib/auth.js';
import { boot, cookieValue, request, waitFor } from './helpers.js';

const PASSWORD = 'hunter2';
const SECRET = 'test-secret-0123456789';
const passwordHash = await hashPassword(PASSWORD);

function authApp(t, extra = {}) {
  return boot(t, {
    auth: { username: 'admin', passwordHash, secret: SECRET },
    ...extra,
  });
}

test('unauthenticated: API is 401, pages redirect, login page loads', async (t) => {
  const { base } = await authApp(t);

  const api = await request(base, 'GET', '/_api/list?path=');
  assert.equal(api.status, 401);
  assert.ok(api.json.error);

  const page = await request(base, 'GET', '/', { headers: { Accept: 'text/html' } });
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/_login?next=%2F');

  const file = await request(base, 'GET', '/uploads/photo.jpg');
  assert.equal(file.status, 401);

  const login = await request(base, 'GET', '/_login');
  assert.equal(login.status, 200);
  assert.match(login.text, /type="password"/);
  assert.match(login.text, /name="username"/);

  const style = await request(base, 'GET', '/_app/style.css');
  assert.equal(style.status, 200);

  const appJs = await request(base, 'GET', '/_app/app.js');
  assert.equal(appJs.status, 401);

  const health = await request(base, 'GET', '/_api/health');
  assert.equal(health.status, 200);
  assert.equal(health.text, 'ok');
});

test('login page only redirects to same-site paths', async (t) => {
  const { base } = await authApp(t);

  const evil = await request(base, 'GET', '/_login?next=%2F%2Fevil.example');
  assert.equal(evil.status, 200);
  assert.ok(evil.text.includes('const NEXT = "/";'));

  const good = await request(base, 'GET', '/_login?next=%2Fsaved%3Fx%3D1');
  assert.ok(good.text.includes('const NEXT = "/saved?x=1";'));
});

test('correct login sets a working session cookie', async (t) => {
  const { base } = await authApp(t);

  const login = await request(base, 'POST', '/_api/login', {
    json: { username: 'admin', password: PASSWORD },
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.ok, true);

  const cookie = login.headers.get('set-cookie');
  assert.ok(cookie);
  assert.match(cookie, /fs_session=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\//);

  const value = cookieValue(cookie);
  const list = await request(base, 'GET', '/_api/list?path=', { headers: { Cookie: value } });
  assert.equal(list.status, 200);
  assert.equal(list.json.features.auth, true);
  assert.equal(list.json.features.user, 'admin');

  const wrongUser = await request(base, 'POST', '/_api/login', {
    json: { username: 'someone', password: PASSWORD },
  });
  assert.equal(wrongUser.status, 401);
});

test('five wrong passwords lock the address', async (t) => {
  const { base } = await authApp(t);

  for (let i = 0; i < 5; i += 1) {
    const res = await request(base, 'POST', '/_api/login', {
      json: { username: 'admin', password: 'nope' },
    });
    assert.equal(res.status, 401, `attempt ${i + 1}`);
  }

  const locked = await request(base, 'POST', '/_api/login', {
    json: { username: 'admin', password: PASSWORD },
  });
  assert.equal(locked.status, 429);
  assert.ok(locked.headers.get('retry-after'));
});

test('tampered and expired cookies are rejected', async (t) => {
  const { base } = await authApp(t);

  const valid = createSession(SECRET).value;
  const tampered = `${valid.slice(0, -1)}${valid.endsWith('A') ? 'B' : 'A'}`;
  const bad = await request(base, 'GET', '/_api/list?path=', {
    headers: { Cookie: `fs_session=${tampered}` },
  });
  assert.equal(bad.status, 401);

  const expired = createSession(SECRET, Date.now() - SESSION_TTL_MS - 60_000).value;
  const old = await request(base, 'GET', '/_api/list?path=', {
    headers: { Cookie: `fs_session=${expired}` },
  });
  assert.equal(old.status, 401);

  const forged = `${Date.now() + 60_000}.not-a-signature`;
  const forgedRes = await request(base, 'GET', '/_api/list?path=', {
    headers: { Cookie: `fs_session=${forged}` },
  });
  assert.equal(forgedRes.status, 401);
});

test('logout needs the token and clears the cookie', async (t) => {
  const { base, token } = await authApp(t);
  const login = await request(base, 'POST', '/_api/login', {
    json: { username: 'admin', password: PASSWORD },
  });
  const cookie = cookieValue(login.headers.get('set-cookie'));

  const noToken = await request(base, 'POST', '/_api/logout', {
    headers: { Cookie: cookie },
  });
  assert.equal(noToken.status, 403);

  const out = await request(base, 'POST', '/_api/logout', {
    token,
    headers: { Cookie: cookie },
  });
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie'), /fs_session=;/);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
});

test('password-only login hides the username field', async (t) => {
  const { base } = await boot(t, {
    auth: { username: '', passwordHash, secret: SECRET },
  });

  const page = await request(base, 'GET', '/_login');
  assert.doesNotMatch(page.text, /name="username"/);

  const login = await request(base, 'POST', '/_api/login', {
    json: { password: PASSWORD },
  });
  assert.equal(login.status, 200);
});

test('Secure cookie flag follows https publicUrl', async (t) => {
  const { base } = await authApp(t, { publicUrl: 'https://files.example.com' });
  const login = await request(base, 'POST', '/_api/login', {
    json: { username: 'admin', password: PASSWORD },
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /Secure/);
});

test('the Origin check also accepts the configured publicUrl origin', async (t) => {
  const { base, token } = await boot(t, { publicUrl: 'https://files.example.com' });
  const res = await request(base, 'POST', '/_api/logout', {
    token,
    headers: { Origin: 'https://files.example.com' },
  });
  assert.equal(res.status, 200);
});

test('X-Forwarded-For and CF-Connecting-IP are ignored without trustProxy', async (t) => {
  const logs = [];
  const { base } = await boot(t, { onLog: (entry) => logs.push(entry) });

  await request(base, 'GET', '/_api/health', {
    headers: { 'X-Forwarded-For': '1.2.3.4', 'CF-Connecting-IP': '5.6.7.8' },
  });
  assert.equal(await waitFor(() => logs.length > 0), true);
  assert.equal(logs[0].ip, '127.0.0.1');
});

test('trustProxy reads the real client address', async (t) => {
  const logs = [];
  const { base } = await boot(t, { trustProxy: true, onLog: (entry) => logs.push(entry) });

  await request(base, 'GET', '/_api/health', {
    headers: { 'X-Forwarded-For': '1.2.3.4, 10.0.0.1' },
  });
  assert.equal(await waitFor(() => logs.length > 0), true);
  assert.equal(logs[0].ip, '1.2.3.4');

  logs.length = 0;
  await request(base, 'GET', '/_api/health', {
    headers: { 'X-Forwarded-For': '1.2.3.4', 'CF-Connecting-IP': '5.6.7.8' },
  });
  assert.equal(await waitFor(() => logs.length > 0), true);
  assert.equal(logs[0].ip, '5.6.7.8');
});

test('trustProxy treats X-Forwarded-Proto https as a secure request', async (t) => {
  const { base } = await boot(t, {
    trustProxy: true,
    auth: { username: 'admin', passwordHash, secret: SECRET },
  });

  const login = await request(base, 'POST', '/_api/login', {
    json: { username: 'admin', password: PASSWORD },
    headers: { 'X-Forwarded-Proto': 'https' },
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /Secure/);
});
