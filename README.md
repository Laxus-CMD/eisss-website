# EISSS website — authenticated entrance

The site is served by a small zero-dependency Node server (Node 20+) that enforces
authentication on the server. Every page, asset and `/api/*` route except the login page
requires a valid session; unauthenticated visitors are redirected to `/login`.

```
npm run seed     # creates the user store (data/users.test.json, git-ignored)
npm start        # http://127.0.0.1:3000
npm test         # automated auth / access-control tests
```

## Accounts

Accounts are created only by `server/seed.js`; passwords are stored as salted scrypt hashes
in `data/` (git-ignored). Nothing is shown or prefilled on the login page.

| Env var | Effect |
| --- | --- |
| `SEED_TESTER_PASSWORD` | Password for the `tester` role (read-only sample data, no admin/config/account access) |
| `SEED_ADMIN_PASSWORD` | Optionally creates an `admin` account |
| `USER_DB` | Override user-store path |

**Test environment only:** when `NODE_ENV` is not `production` and `SEED_TESTER_PASSWORD` is unset,
the seed uses the agreed temporary tester password. With `NODE_ENV=production` the seed and server
refuse to run without strong (14+ character) credentials and use `Secure` cookies.

## Security properties

- scrypt password hashing; constant-time compare; unknown users cost the same as known ones.
- Opaque 256-bit session tokens, only their SHA-256 is kept server-side; `HttpOnly`, `SameSite=Strict`, `Secure` in production.
- 30 min idle timeout, 8 h absolute limit; "keep me signed in" extends to 7 days. Logout destroys the session server-side.
- Rate limit: 5 failed attempts per IP and per username per 15 min, then HTTP 429.
- Origin and content-type checks on login/logout; CSP, `X-Frame-Options`, `nosniff`.
- Role checks on the server: `/api/admin/*` returns 403 for `tester`.

## Deployment notes

- Sessions and rate-limit counters are in memory (single instance; restart signs everyone out).
- Run behind HTTPS in any shared environment. Static hosts (e.g. GitHub Pages) cannot enforce
  this; the site must be served through this server to be private.
- The tester password is temporary. Do not expose the app publicly or to production with it.
