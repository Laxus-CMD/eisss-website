'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { verifyPassword, DUMMY_HASH, SessionStore, RateLimiter } = require('./auth');
const sample = require('./sample-data');

const ROOT = path.join(__dirname, '..');
const COOKIE = 'eisss_sid';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.json': 'application/json' };

// Only these files are readable without a session (they make up the login page).
const PUBLIC_FILES = new Set(['/assets/css/motion.css', '/assets/css/login.css', '/assets/js/login.js', '/assets/img/logo.png', '/assets/img/favicon.png', '/assets/img/photos/power-station.jpg']);

function createApp({ userStore, secureCookies = false, trustProxy = false, sessions, limiter } = {}) {
  sessions = sessions || new SessionStore({ idleMs: 30 * 60e3, absoluteMs: 8 * 3600e3, rememberMs: 7 * 24 * 3600e3 });
  limiter = limiter || new RateLimiter({ max: 5, windowMs: 15 * 60e3 });

  const baseHeaders = {
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
  };
  const send = (res, code, body, headers = {}) => { res.writeHead(code, { 'Cache-Control': 'no-store', ...baseHeaders, ...headers }); res.end(body); };
  const json = (res, code, obj, headers = {}) => send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json', ...headers });

  const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((c) => c.trim().split(/=(.*)/s).slice(0, 2)).filter(([k]) => k));
  const cookieStr = (value, maxAgeSec) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict${secureCookies ? '; Secure' : ''}${maxAgeSec != null ? `; Max-Age=${maxAgeSec}` : ''}`;

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > 4096) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { reject(e); } });
      req.on('error', reject);
    });
  }
  const sameOrigin = (req) => !req.headers.origin || req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`;

  function serveFile(res, rel) {
    const abs = path.normalize(path.join(ROOT, rel));
    const okAsset = abs.startsWith(path.join(ROOT, 'assets') + path.sep);
    if (!okAsset && abs !== path.join(ROOT, 'index.html') && abs !== path.join(ROOT, 'showroom.html')) return send(res, 404, 'Not found');
    fs.readFile(abs, (err, buf) => {
      if (err) return send(res, 404, 'Not found');
      send(res, 200, buf, {
        'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': PUBLIC_FILES.has(rel) ? 'public, max-age=3600' : 'private, no-store',
      });
    });
  }

  const handler = async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let p;
    try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request'); }
    const token = parseCookies(req.headers.cookie)[COOKIE];
    const session = sessions.get(token);

    // ----- auth endpoints -----
    if (p === '/api/login' && req.method === 'POST') {
      if (!sameOrigin(req) || !(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 400, { error: 'Bad request.' });
      let body;
      try { body = await readBody(req); } catch { return json(res, 400, { error: 'Bad request.' }); }
      const username = typeof body.username === 'string' ? body.username.trim().slice(0, 64) : '';
      const password = typeof body.password === 'string' ? body.password.slice(0, 256) : '';
      if (!username || !password) return json(res, 400, { error: 'Enter your username and password.' });

      const fwd = trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : '';
      const keys = [`ip:${fwd || req.socket.remoteAddress}`, `user:${username.toLowerCase()}`];
      const wait = limiter.retryAfterSec(keys);
      if (wait) return json(res, 429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` }, { 'Retry-After': String(wait) });

      const user = userStore.find(username);
      const ok = verifyPassword(password, user ? user.passwordHash : DUMMY_HASH) && !!user;
      if (!ok) { limiter.fail(keys); return json(res, 401, { error: 'Incorrect username or password.' }); }
      limiter.reset(keys);
      if (token) sessions.destroy(token); // rotate: never keep a pre-login token alive
      const remember = body.remember === true;
      const { token: sid, maxAgeMs } = sessions.create(user, remember);
      return json(res, 200, { ok: true, user: { username: user.username, name: user.name, role: user.role } },
        { 'Set-Cookie': cookieStr(sid, remember ? Math.floor(maxAgeMs / 1000) : undefined) });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      if (!sameOrigin(req)) return json(res, 400, { error: 'Bad request.' });
      sessions.destroy(token);
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookieStr('', 0) });
    }

    // ----- login page and its assets -----
    if (p === '/login') {
      if (session) return send(res, 302, '', { Location: '/' });
      return fs.readFile(path.join(ROOT, 'login.html'), (e, b) => (e ? send(res, 500, 'Error') : send(res, 200, b, { 'Content-Type': MIME['.html'] })));
    }
    if (req.method === 'GET' && PUBLIC_FILES.has(p)) return serveFile(res, p);

    // ----- everything below requires a valid server-side session -----
    if (!session) {
      if (p.startsWith('/api/')) return json(res, 401, { error: 'Authentication required.' });
      const next = p === '/' || p === '/index.html' ? '' : `?next=${encodeURIComponent(p)}`;
      return send(res, 302, '', { Location: `/login${next}` });
    }

    if (p === '/api/me') return json(res, 200, { username: session.username, name: session.name, role: session.role });
    if (p === '/api/projects' && req.method === 'GET') return json(res, 200, { projects: sample.projects, sample: session.role === 'tester' });
    if (p.startsWith('/api/admin/')) {
      if (session.role !== 'admin') return json(res, 403, { error: 'You do not have permission to perform this action.' });
      return json(res, 200, { ok: true });
    }
    if (p.startsWith('/api/')) return json(res, 404, { error: 'Not found' });

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (p === '/' || p === '/index.html') return serveFile(res, 'index.html');
    if (p === '/showroom' || p === '/showroom.html') return serveFile(res, 'showroom.html');
    return serveFile(res, p);
  };

  return http.createServer((req, res) => { handler(req, res).catch(() => { if (!res.headersSent) json(res, 500, { error: 'Server error.' }); }); });
}

module.exports = { createApp, COOKIE };
