'use strict';
// Controlled server-side seed. Credentials never live in the frontend or in committed config.
//   SEED_TESTER_PASSWORD   password for the isolated tester account
//   SEED_ADMIN_PASSWORD    (optional) also creates an `admin` account
// Outside production only, an unset tester password falls back to the agreed temporary value.
// In production the seed refuses to run without explicit, strong credentials.
const path = require('node:path');
const { UserStore } = require('./auth');

const TEMP_TESTER_PASSWORD = 'tester'; // temporary: isolated non-production test environment only

function seed({ file, env = process.env } = {}) {
  const production = env.NODE_ENV === 'production';
  const store = new UserStore(file || env.USER_DB || path.join(__dirname, '..', 'data', 'users.test.json'));
  const strong = (p) => typeof p === 'string' && p.length >= 14;

  let testerPw = env.SEED_TESTER_PASSWORD;
  if (!testerPw) {
    if (production) throw new Error('Refusing to seed in production without SEED_TESTER_PASSWORD (14+ chars).');
    testerPw = TEMP_TESTER_PASSWORD;
  }
  if (production && !strong(testerPw)) throw new Error('Production requires strong credentials (14+ chars).');
  store.upsert({ username: 'tester', password: testerPw, role: 'tester', name: 'Product Tester' });

  if (env.SEED_ADMIN_PASSWORD) {
    if (production && !strong(env.SEED_ADMIN_PASSWORD)) throw new Error('Admin password must be 14+ chars in production.');
    store.upsert({ username: 'admin', password: env.SEED_ADMIN_PASSWORD, role: 'admin', name: 'Administrator' });
  }
  return store;
}

if (require.main === module) {
  try { const s = seed(); console.log('Seeded users into', s.file); } catch (e) { console.error(e.message); process.exit(1); }
}
module.exports = { seed };
