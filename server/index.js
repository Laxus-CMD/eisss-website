'use strict';
const path = require('node:path');
const { createApp } = require('./app');
const { UserStore } = require('./auth');
const { seed } = require('./seed');

const production = process.env.NODE_ENV === 'production';
const file = process.env.USER_DB || path.join(__dirname, '..', 'data', production ? 'users.json' : 'users.test.json');
const userStore = new UserStore(file);
if (!userStore.load().users.length) {
  if (production) { console.error('No users. Run `npm run seed` with strong credentials first.'); process.exit(1); }
  seed({ file }); console.log('Seeded isolated test user store:', file);
}
const port = Number(process.env.PORT) || 3000;
createApp({ userStore, secureCookies: production || process.env.COOKIE_SECURE === "1", trustProxy: process.env.TRUST_PROXY === "1" }).listen(port, process.env.HOST || '127.0.0.1', () => console.log(`EISSS listening on http://127.0.0.1:${port}`));
