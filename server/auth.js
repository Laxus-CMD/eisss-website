'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.keylen, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

function verifyPassword(password, stored) {
  const [alg, saltB64, keyB64] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(actual, expected);
}

// Unknown usernames are verified against this so they cost the same as known ones.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));

/* ---------- user store: server-side file, populated only by the seed process ---------- */
class UserStore {
  constructor(file) { this.file = file; }
  load() {
    try { return JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return { users: [] }; }
  }
  save(db) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(db, null, 2), { mode: 0o600 });
  }
  find(username) {
    const u = String(username).toLowerCase();
    return this.load().users.find((x) => x.username === u) || null;
  }
  upsert({ username, password, role, name }) {
    const db = this.load();
    const rec = { username: username.toLowerCase(), role, name, passwordHash: hashPassword(password), updatedAt: new Date().toISOString() };
    const i = db.users.findIndex((x) => x.username === rec.username);
    if (i >= 0) db.users[i] = rec; else db.users.push(rec);
    this.save(db);
  }
}

/* ---------- sessions: random opaque token; only its SHA-256 is kept server-side ---------- */
class SessionStore {
  constructor({ idleMs, absoluteMs, rememberMs }) {
    this.idleMs = idleMs; this.absoluteMs = absoluteMs; this.rememberMs = rememberMs;
    this.map = new Map();
  }
  static digest(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
  create(user, remember) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    const life = remember ? this.rememberMs : this.absoluteMs;
    this.map.set(SessionStore.digest(token), {
      username: user.username, role: user.role, name: user.name,
      expiresAt: now + life, lastSeen: now, remember: !!remember,
    });
    return { token, maxAgeMs: life };
  }
  get(token) {
    if (!token) return null;
    const key = SessionStore.digest(token);
    const s = this.map.get(key);
    if (!s) return null;
    const now = Date.now();
    // "Remember me" sessions skip the idle timeout but still hit the absolute expiry.
    if (now > s.expiresAt || (!s.remember && now - s.lastSeen > this.idleMs)) { this.map.delete(key); return null; }
    s.lastSeen = now;
    return s;
  }
  destroy(token) { if (token) this.map.delete(SessionStore.digest(token)); }
}

/* ---------- login rate limiting, keyed per IP and per username ---------- */
class RateLimiter {
  constructor({ max, windowMs }) { this.max = max; this.windowMs = windowMs; this.hits = new Map(); }
  _prune(key, now) {
    const arr = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (arr.length) this.hits.set(key, arr); else this.hits.delete(key);
    return arr;
  }
  retryAfterSec(keys) {
    const now = Date.now(); let worst = 0;
    for (const k of keys) {
      const arr = this._prune(k, now);
      if (arr.length >= this.max) worst = Math.max(worst, Math.ceil((arr[0] + this.windowMs - now) / 1000));
    }
    return worst;
  }
  fail(keys) { const now = Date.now(); for (const k of keys) { const a = this._prune(k, now); a.push(now); this.hits.set(k, a); } }
  reset(keys) { for (const k of keys) this.hits.delete(k); }
}

module.exports = { hashPassword, verifyPassword, DUMMY_HASH, UserStore, SessionStore, RateLimiter };
