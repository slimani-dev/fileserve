import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../lib/server.js';

export async function makeRoot() {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'fileserve-test-'));
}

export async function startServer(root, options = {}) {
  const app = createApp({
    root,
    version: '0.0.0-test',
    thumbs: false,
    ...options,
  });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = app.server.address();
  return {
    app,
    port,
    base: `http://127.0.0.1:${port}`,
    token: app.token,
    close: () => new Promise((resolve) => {
      try { app.server.closeAllConnections?.(); } catch { /* older Node */ }
      app.server.close(() => {
        Promise.resolve(app.closeShares?.()).finally(resolve);
      });
    }),
  };
}

export async function boot(t, options = {}) {
  const root = await makeRoot();
  const server = await startServer(root, options);
  t.after(async () => {
    await server.close();
    await fsp.rm(root, { recursive: true, force: true });
  });
  return { root, ...server };
}

export async function request(base, method, target, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.token) headers['X-Fileserve-Token'] = options.token;
  let body = options.body;
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  }
  const res = await fetch(base + target, {
    method,
    headers,
    body,
    redirect: options.redirect || 'manual',
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* plain text */ }
  return { status: res.status, headers: res.headers, text, json, res };
}

export async function waitFor(check, { timeout = 4000, interval = 25 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return true;
    await new Promise((resolve) => { setTimeout(resolve, interval); });
  }
  return false;
}

export async function names(dir) {
  return (await fsp.readdir(dir)).sort();
}

export function cookieValue(setCookie) {
  return String(setCookie || '').split(';')[0];
}

// PUT a partial body and destroy the socket, the way a cancelled browser
// upload does. Resolves when the client side is done (or errored).
export function abortedUpload(base, target, token, declared = 8 * 1024 * 1024) {
  return new Promise((resolve) => {
    const url = new URL(base + target);
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: `${url.pathname}${url.search}`,
      method: 'PUT',
      headers: { 'X-Fileserve-Token': token, 'Content-Length': String(declared) },
    }, (res) => {
      res.resume();
      res.on('end', () => done('response'));
      res.on('error', () => done('aborted'));
    });
    req.on('error', () => done('aborted'));
    req.write(Buffer.alloc(64 * 1024));
    setTimeout(() => { req.destroy(); done('aborted'); }, 100);
  });
}

export function symlink(target, link) {
  fs.symlinkSync(target, link);
}

export const ALL_FEATURES = {
  upload: true,
  mkdir: true,
  rename: true,
  copy: true,
  move: true,
  delete: true,
  share: false,
  stop: true,
  wipe: false,
};
