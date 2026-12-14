import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { hashPassword } from '../lib/auth.js';
import { boot, request } from './helpers.js';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><title>Acme</title></svg>';
const CSS = '.app { --brand-color: #ff6600; }';

async function branding(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-brand-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const logo = path.join(dir, 'logo.svg');
  const css = path.join(dir, 'brand.css');
  fs.writeFileSync(logo, SVG);
  fs.writeFileSync(css, CSS);
  return { name: 'Acme Files', logo, css };
}

test('brand assets are served with their content type, etag and only at the two routes', async (t) => {
  const brand = await branding(t);
  const server = await boot(t, { features: { share: true }, branding: brand });

  const logo = await request(server.base, 'GET', '/_app/brand/logo');
  assert.equal(logo.status, 200);
  assert.equal(logo.headers.get('content-type'), 'image/svg+xml');
  assert.equal(logo.text, SVG);
  assert.ok(logo.headers.get('etag'));

  const cached = await request(server.base, 'GET', '/_app/brand/logo', {
    headers: { 'If-None-Match': logo.headers.get('etag') },
  });
  assert.equal(cached.status, 304);

  const css = await request(server.base, 'GET', '/_app/brand/custom.css');
  assert.equal(css.status, 200);
  assert.equal(css.headers.get('content-type'), 'text/css');
  assert.equal(css.text, CSS);

  const other = await request(server.base, 'GET', '/_app/brand/anything');
  assert.equal(other.status, 404);

  const list = await request(server.base, 'GET', '/_api/list?path=');
  assert.deepEqual(list.json.features.brand, { name: 'Acme Files', logo: true, css: true });
});

test('the login page uses the brand and both assets stay public with auth on', async (t) => {
  const brand = await branding(t);
  const passwordHash = await hashPassword('admin-pw');
  const server = await boot(t, {
    branding: brand,
    auth: { username: 'me', passwordHash, secret: 'brand-secret' },
  });

  const page = await request(server.base, 'GET', '/_login');
  assert.equal(page.status, 200);
  assert.match(page.text, /Acme Files/);
  assert.match(page.text, /\/_app\/brand\/custom\.css/);
  assert.match(page.text, /\/_app\/brand\/logo/);

  for (const asset of ['/_app/brand/logo', '/_app/brand/custom.css']) {
    const res = await request(server.base, 'GET', asset);
    assert.equal(res.status, 200, asset);
  }
  const appJs = await request(server.base, 'GET', '/_app/app.js');
  assert.equal(appJs.status, 401);
});

test('the share page data carries the brand for the UI', async (t) => {
  const brand = await branding(t);
  const server = await boot(t, { features: { share: true }, branding: brand });
  fs.writeFileSync(path.join(server.root, 'file.txt'), 'x');

  const share = await request(server.base, 'POST', '/_api/share', {
    token: server.token,
    json: { path: 'file.txt' },
  });
  const page = await request(server.base, 'GET', `/s/${share.json.id}`);
  const match = page.text.match(/<script id="share-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(match);
  const data = JSON.parse(match[1]);
  assert.deepEqual(data.brand, { name: 'Acme Files', logo: true, css: true });
});
