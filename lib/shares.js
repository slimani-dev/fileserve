import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SHARE_EXPIRIES = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '72h': 72 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  never: null,
};

export function shareId() {
  return crypto.randomBytes(16).toString('base64url');
}

export function defaultSharesPath() {
  const home = os.homedir();
  const base = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return path.join(base, 'fileserve', 'shares.db');
}

function expandHome(target) {
  if (target === '~') return os.homedir();
  if (target.startsWith('~/')) return path.join(os.homedir(), target.slice(2));
  return target;
}

function normalizeRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    path: row.path,
    dir: Boolean(row.dir),
    createdAt: Number(row.created_at),
    expiresAt: row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
    passwordHash: row.password_hash || null,
  };
}

function cleanInput(input) {
  if (!input || typeof input.path !== 'string') throw new Error('A share path is required');
  const expiresAt = input.expiresAt === undefined ? null : input.expiresAt;
  return {
    id: shareId(),
    path: input.path,
    dir: Boolean(input.dir),
    createdAt: Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    passwordHash: typeof input.passwordHash === 'string' && input.passwordHash
      ? input.passwordHash
      : null,
  };
}

// In-memory store. Shares vanish on restart; the 60 s sweep keeps expired ones
// from lingering in a long-running process. The timer is unref'd so it never
// keeps Node alive on its own.
export function createMemoryStore() {
  const items = new Map();

  const store = {
    kind: 'memory',
    file: null,

    create(input) {
      const share = cleanInput(input);
      items.set(share.id, share);
      return { ...share };
    },

    get(id) {
      const share = items.get(id);
      return share ? { ...share } : null;
    },

    list() {
      return [...items.values()]
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((share) => ({ ...share }));
    },

    revoke(id) {
      return items.delete(id);
    },

    sweep() {
      const now = Date.now();
      let removed = 0;
      for (const [id, share] of items) {
        if (share.expiresAt !== null && share.expiresAt <= now) {
          items.delete(id);
          removed += 1;
        }
      }
      return removed;
    },

    close() {
      clearInterval(timer);
    },
  };

  const timer = setInterval(() => store.sweep(), 60_000);
  timer.unref?.();
  return store;
}

// SQLite store using Node's built-in module. Loaded dynamically so a Node
// without node:sqlite still starts fileserve (the factory falls back to memory).
export async function createSqliteStore(file = defaultSharesPath()) {
  const target = path.resolve(expandHome(file));
  const dir = path.dirname(target);
  const dirExisted = fs.existsSync(dir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Only tighten a directory we just created; never chmod a shared parent such
  // as /tmp because the user pointed shares.path at /tmp/shares.db.
  if (!dirExisted) {
    try { fs.chmodSync(dir, 0o700); } catch { /* best effort */ }
  }

  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(target);
  try { fs.chmodSync(target, 0o600); } catch { /* keep going */ }

  db.exec(`
    CREATE TABLE IF NOT EXISTS shares (
      id TEXT PRIMARY KEY,
      path TEXT NOT NULL,
      dir INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      expires_at INTEGER,
      password_hash TEXT
    )
  `);

  const insert = db.prepare(
    'INSERT INTO shares (id, path, dir, created_at, expires_at, password_hash) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const select = db.prepare('SELECT id, path, dir, created_at, expires_at, password_hash FROM shares WHERE id = ?');
  const selectAll = db.prepare('SELECT id, path, dir, created_at, expires_at, password_hash FROM shares ORDER BY created_at DESC');
  const remove = db.prepare('DELETE FROM shares WHERE id = ?');
  const expire = db.prepare('DELETE FROM shares WHERE expires_at IS NOT NULL AND expires_at <= ?');

  return {
    kind: 'sqlite',
    file: target,

    create(input) {
      const share = cleanInput(input);
      insert.run(share.id, share.path, share.dir ? 1 : 0, share.createdAt, share.expiresAt, share.passwordHash);
      return { ...share };
    },

    get(id) {
      return normalizeRow(select.get(id));
    },

    list() {
      return selectAll.all().map(normalizeRow);
    },

    revoke(id) {
      const result = remove.run(id);
      return Number(result.changes) > 0;
    },

    sweep() {
      const result = expire.run(Date.now());
      return Number(result.changes) || 0;
    },

    close() {
      db.close();
    },
  };
}

// Build the store named by config. Any sqlite failure (module missing, bad path,
// locked DB) downgrades to memory and reports why, so the server still starts.
export async function createShareStore(sharesConfig = {}, { onWarn } = {}) {
  const storeName = sharesConfig.store === 'sqlite' ? 'sqlite' : 'memory';
  if (storeName === 'memory') return createMemoryStore();

  const file = sharesConfig.path || defaultSharesPath();
  try {
    return await createSqliteStore(file);
  } catch (err) {
    const reason = err?.message || String(err);
    onWarn?.(`shares: could not open sqlite at ${file} (${reason}); using memory instead — links will vanish on restart`);
    const fallback = createMemoryStore();
    fallback.requested = 'sqlite';
    fallback.fallbackReason = reason;
    return fallback;
  }
}
