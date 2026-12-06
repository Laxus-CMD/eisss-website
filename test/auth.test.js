'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../server/app');
const { UserStore, SessionStore, RateLimiter } = require('../server/auth');
const { seed } = require('../server/seed');

let server, base, dir, sessions, limiter;
const TESTER_PW = 'tester'; // supplied by the seed fallback in non-production

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eisss-'));
  const file = path.join(dir, 'users.json');
  seed({ file, env: { SEED_ADMIN_PASSWORD: 'admin-pass-for-tests' } });
  sessions = new SessionStore({ idleMs: 30 * 60e3, absoluteMs: 8 * 3600e3, rememberMs: 7 * 24 * 3600e3 });
  limiter = new RateLimiter({ max: 5, windowMs: 15 * 60e3 });
  server = createApp({ userStore: new UserStore(file), sessions, limiter });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const login = (username, password, extra = {}) => fetch(`${base}/api/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password, ...extra }),
});
const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];
const get = (p, cookie) => fetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });

test('valid tester credentials authenticate and set a hardened cookie', async () => {
  limiter.reset(['ip:127.0.0.1', 'user:tester']);
  const res = await login('tester', TESTER_PW);
  assert.equal(res.status, 200);
  const sc = res.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  assert.doesNotMatch(sc, /Max-Age/, 'non-remembered session is a browser-session cookie');
  assert.equal((await res.json()).user.role, 'tester');
});

test('invalid credentials are rejected with a generic message', async () => {
  const bad = await login('tester', 'wrong');
  const unknown = await login('nobody', 'wrong');
  assert.equal(bad.status, 401); assert.equal(unknown.status, 401);
  assert.equal((await bad.json()).error, (await unknown.json()).error);
  assert.equal((await login('', '')).status, 400);
  limiter.reset(['ip:127.0.0.1', 'user:tester', 'user:nobody']);
});

test('passwords are stored hashed, never in plaintext', () => {
  const raw = fs.readFileSync(path.join(dir, 'users.json'), 'utf8');
  assert.match(raw, /scrypt\$/); assert.ok(!raw.includes('"tester","passwordHash":"tester"'));
  assert.ok(!raw.includes('admin-pass-for-tests'));
});

test('private pages and APIs are blocked without a session', async () => {
  for (const p of ['/', '/index.html', '/assets/css/site.css', '/assets/js/site.js', '/assets/img/photos/stacks.jpg', '/login.html', '/server/auth.js', '/package.json']) {
    const r = await get(p);
    assert.ok([302, 404].includes(r.status), `${p} -> ${r.status}`);
    if (r.status === 302) assert.match(r.headers.get('location'), /^\/login/);
  }
  for (const p of ['/api/me', '/api/projects', '/api/admin/users']) assert.equal((await get(p)).status, 401, p);
  assert.equal((await get('/data/users.test.json')).status, 302);
});

test('login page and its assets are public; traversal is contained', async () => {
  assert.equal((await get('/login')).status, 200);
  assert.equal((await get('/assets/css/login.css')).status, 200);
  assert.equal((await get('/assets/css/motion.css')).status, 200);
  const authed = cookieOf(await login('tester', TESTER_PW));
  for (const p of ['/assets/../server/auth.js', '/assets/%2e%2e/package.json', '/..%2fpackage.json']) {
    assert.equal((await get(p, authed)).status, 404, p);
  }
});

test('session grants access, persists across requests, and redirects /login to the app', async () => {
  const cookie = cookieOf(await login('tester', TESTER_PW));
  assert.equal((await get('/', cookie)).status, 200);
  assert.equal((await get('/', cookie)).status, 200);
  assert.equal((await get('/login', cookie)).status, 302);
  const me = await (await get('/api/me', cookie)).json();
  assert.equal(me.username, 'tester');
});

test('tester gets sample data but is denied administrative operations', async () => {
  const cookie = cookieOf(await login('tester', TESTER_PW));
  const data = await (await get('/api/projects', cookie)).json();
  assert.equal(data.sample, true); assert.ok(data.projects.length >= 3);
  assert.equal((await get('/api/admin/users', cookie)).status, 403);
  const admin = cookieOf(await login('admin', 'admin-pass-for-tests'));
  assert.equal((await get('/api/admin/users', admin)).status, 200);
});

test('logout invalidates the session server-side', async () => {
  const cookie = cookieOf(await login('tester', TESTER_PW));
  const out = await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie } });
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await get('/api/me', cookie)).status, 401, 'old token must no longer work');
  assert.equal((await get('/', cookie)).status, 302);
});

test('idle and absolute session expiry', async () => {
  const cookie = cookieOf(await login('tester', TESTER_PW));
  const real = Date.now;
  try {
    Date.now = () => real() + 31 * 60e3;
    assert.equal((await get('/api/me', cookie)).status, 401, 'idle timeout');
    Date.now = real;
    const remembered = cookieOf(await login('tester', TESTER_PW, { remember: true }));
    Date.now = () => real() + 3 * 24 * 3600e3;
    assert.equal((await get('/api/me', remembered)).status, 200, 'remembered survives idle');
    Date.now = () => real() + 8 * 24 * 3600e3;
    assert.equal((await get('/api/me', remembered)).status, 401, 'absolute expiry');
  } finally { Date.now = real; }
});

test('remember me sets a persistent cookie', async () => {
  const res = await login('tester', TESTER_PW, { remember: true });
  assert.match(res.headers.get('set-cookie'), /Max-Age=604800/);
});

test('cross-origin and non-JSON login attempts are refused', async () => {
  const x = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{"username":"tester","password":"tester"}' });
  assert.equal(x.status, 400);
  const f = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=tester&password=tester' });
  assert.equal(f.status, 400);
});

test('login rate limiting locks out repeated failures, even for the correct password', async () => {
  limiter.reset(['ip:127.0.0.1', 'user:tester']);
  for (let i = 0; i < 5; i++) assert.equal((await login('tester', 'nope')).status, 401);
  const locked = await login('tester', TESTER_PW);
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers.get('retry-after')) > 0);
  limiter.reset(['ip:127.0.0.1', 'user:tester']);
});

test('seed refuses weak or missing credentials in production', () => {
  const file = path.join(dir, 'prod.json');
  assert.throws(() => seed({ file, env: { NODE_ENV: 'production' } }), /SEED_TESTER_PASSWORD/);
  assert.throws(() => seed({ file, env: { NODE_ENV: 'production', SEED_TESTER_PASSWORD: 'tester' } }), /strong/);
  assert.doesNotThrow(() => seed({ file, env: { NODE_ENV: 'production', SEED_TESTER_PASSWORD: 'a-long-unique-passphrase' } }));
});

test('frontend contains no hardcoded credentials', () => {
  const root = path.join(__dirname, '..');
  for (const f of ['login.html', 'assets/js/login.js', 'assets/js/site.js', 'index.html']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.doesNotMatch(src, /['"]tester['"]/i, f);
  }
  const html = fs.readFileSync(path.join(root, 'login.html'), 'utf8');
  assert.doesNotMatch(html, /<input[^>]*\bvalue=/i, 'no prefilled fields');
  assert.doesNotMatch(html, /guest|demo|register|sign up|continue with|sign in with/i);
});
