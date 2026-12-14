import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { boot, request } from './helpers.js';

async function setup(t) {
  const server = await boot(t, { features: { share: true } });
  const dir = path.join(server.root, 'media');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'movie.mp4'), 'video');
  fs.writeFileSync(path.join(dir, 'movie.srt'), '1\n00:00:01,000 --> 00:00:02,500\nHello\n');
  fs.writeFileSync(path.join(dir, 'movie.en.srt'), '1\n00:00:03,000 --> 00:00:04,000\nHi there\n');
  fs.writeFileSync(path.join(dir, 'movie.es.vtt'), 'WEBVTT\n\n00:00:05.000 --> 00:00:06.000\nHola\n');
  fs.writeFileSync(path.join(dir, 'other.fr.srt'), '1\n00:00:01,000 --> 00:00:02,000\nNon\n');
  fs.writeFileSync(path.join(dir, 'movie.txt'), 'not subtitles');
  return server;
}

test('sidecar subtitles are listed with language labels', async (t) => {
  const server = await setup(t);
  const res = await request(server.base, 'GET', '/_api/subs?path=media/movie.mp4');
  assert.equal(res.status, 200);
  const subs = res.json.subtitles;
  assert.deepEqual(subs, [
    { path: 'media/movie.srt', label: 'Subtitles', lang: '' },
    { path: 'media/movie.en.srt', label: 'English', lang: 'en' },
    { path: 'media/movie.es.vtt', label: 'Español', lang: 'es' },
  ]);
});

test('SRT is converted to WebVTT on the fly and VTT is served as-is', async (t) => {
  const server = await setup(t);
  const srt = await request(server.base, 'GET', '/_api/vtt?path=media/movie.srt');
  assert.equal(srt.status, 200);
  assert.equal(srt.headers.get('content-type'), 'text/vtt; charset=utf-8');
  assert.equal(srt.text, 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nHello\n');

  const vtt = await request(server.base, 'GET', '/_api/vtt?path=media/movie.es.vtt');
  assert.equal(vtt.status, 200);
  assert.equal(vtt.text, 'WEBVTT\n\n00:00:05.000 --> 00:00:06.000\nHola\n');

  const notSub = await request(server.base, 'GET', '/_api/vtt?path=media/movie.txt');
  assert.equal(notSub.status, 415);

  const missing = await request(server.base, 'GET', '/_api/vtt?path=media/nope.srt');
  assert.equal(missing.status, 404);
});

test('subtitle routes are scoped on share links', async (t) => {
  const server = await setup(t);
  const share = await request(server.base, 'POST', '/_api/share', {
    token: server.token,
    json: { path: 'media' },
  });
  assert.equal(share.status, 201);
  const base = `/s/${share.json.id}`;

  const subs = await request(server.base, 'GET', `${base}/_api/subs?path=movie.mp4`);
  assert.equal(subs.status, 200);
  assert.equal(subs.json.subtitles.length, 3);

  const vtt = await request(server.base, 'GET', `${base}/_api/vtt?path=movie.en.srt`);
  assert.equal(vtt.status, 200);
  assert.match(vtt.text, /^WEBVTT/);

  const outside = await request(server.base, 'GET', `${base}/_api/subs?path=../outside.mp4`);
  assert.equal(outside.status, 404);
});

test('a file share does not expose sibling subtitles', async (t) => {
  const server = await setup(t);
  const share = await request(server.base, 'POST', '/_api/share', {
    token: server.token,
    json: { path: 'media/movie.mp4' },
  });
  const subs = await request(server.base, 'GET', `/s/${share.json.id}/_api/subs?path=movie.mp4`);
  assert.equal(subs.status, 200);
  assert.deepEqual(subs.json.subtitles, []);

  const vtt = await request(server.base, 'GET', `/s/${share.json.id}/_api/vtt?path=movie.en.srt`);
  assert.equal(vtt.status, 404);
});
