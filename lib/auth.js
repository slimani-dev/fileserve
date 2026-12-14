import crypto from 'node:crypto';

export const SESSION_COOKIE = 'fs_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// scrypt parameters. N=16384, r=8, p=1 is the Node default and takes a few
// dozen milliseconds, which is fine for a login form.
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function derive(password, salt, N, r, p, keylen) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, {
      N,
      r,
      p,
      // Node's 32 MB default is exactly at the edge for N=16384,r=8; give it room.
      maxmem: 256 * N * r,
    }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

// scrypt$N$r$p$salt$hash — everything needed to verify later, base64url encoded.
export async function hashPassword(password) {
  if (typeof password !== 'string' || !password) {
    throw new Error('Password must be a non-empty string');
  }
  const salt = crypto.randomBytes(16);
  const key = await derive(password, salt, SCRYPT.N, SCRYPT.r, SCRYPT.p, SCRYPT.keylen);
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  if (N < 2 || N > 1 << 20 || r < 1 || r > 64 || p < 1 || p > 64) return false;

  let salt;
  let expected;
  try {
    salt = Buffer.from(parts[4], 'base64url');
    expected = Buffer.from(parts[5], 'base64url');
  } catch {
    return false;
  }
  if (!salt.length || !expected.length) return false;

  let actual;
  try {
    actual = await derive(password, salt, N, r, p, expected.length);
  } catch {
    return false;
  }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function sessionMac(secret, expires) {
  return crypto.createHmac('sha256', secret).update(`${SESSION_COOKIE}.${expires}`).digest('base64url');
}

// `<expiresMs>.<hmac>` — no user data inside, the cookie only proves that this
// browser knew the password and that the signature is ours.
export function createSession(secret, now = Date.now()) {
  if (typeof secret !== 'string' || !secret) throw new Error('A session secret is required');
  const expires = now + SESSION_TTL_MS;
  return { value: `${expires}.${sessionMac(secret, expires)}`, expires };
}

export function verifySession(value, secret, now = Date.now()) {
  if (typeof value !== 'string' || typeof secret !== 'string' || !secret) return false;
  const dot = value.indexOf('.');
  if (dot <= 0) return false;
  const expiresText = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  if (!/^\d{1,16}$/.test(expiresText)) return false;
  const expires = Number(expiresText);
  if (!Number.isSafeInteger(expires) || expires <= now) return false;

  const expected = sessionMac(secret, expires);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key) continue;
    let value = part.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try { out[key] = decodeURIComponent(value); } catch { out[key] = value; }
  }
  return out;
}

// Per-IP login backoff. Five failures lock for 30 s; every further failure
// doubles it. A successful login forgets the address.
export function createLoginThrottle({ limit = 5, baseMs = 30_000, maxMs = 6 * 60 * 60 * 1000 } = {}) {
  const entries = new Map(); // ip -> { fails, until }

  function prune(now) {
    for (const [ip, entry] of entries) {
      if (entry.until && entry.until <= now) {
        // The lock expired; keep the failure count so the next failure doubles,
        // but drop entries that have been quiet for a day to bound memory.
        if (now - entry.until > 24 * 60 * 60 * 1000) entries.delete(ip);
      }
    }
    if (entries.size > 5000) {
      for (const ip of entries.keys()) {
        entries.delete(ip);
        if (entries.size <= 2500) break;
      }
    }
  }

  return {
    // Milliseconds left on the lock, 0 when the address may try again.
    check(ip) {
      const now = Date.now();
      prune(now);
      const entry = entries.get(ip);
      if (!entry || !entry.until) return 0;
      return entry.until > now ? entry.until - now : 0;
    },
    fail(ip) {
      const now = Date.now();
      prune(now);
      const entry = entries.get(ip) || { fails: 0, until: 0 };
      entry.fails += 1;
      if (entry.fails >= limit) {
        entry.until = now + Math.min(maxMs, baseMs * 2 ** (entry.fails - limit));
      }
      entries.set(ip, entry);
      return entry.until > now ? entry.until - now : 0;
    },
    success(ip) {
      entries.delete(ip);
    },
    size() {
      return entries.size;
    },
  };
}
