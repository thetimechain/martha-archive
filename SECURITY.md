# Security Policy

This is a server-rendered Hono + Postgres application deployed on fly.io. It
has no user accounts and stores no user data; the only privileged surface is a
single token-gated admin page.

## What we care about

- **SQL injection.** All queries go through Drizzle ORM or the `postgres`
  tagged-template client; report anything that interpolates request input into
  SQL.
- **Cross-site scripting (XSS).** Episode and entity data are rendered through
  Hono's JSX, which escapes by default. The dataset is treated as untrusted
  input (anyone can PR a change to `data/`), so any sink that bypasses
  escaping (`dangerouslySetInnerHTML`-style raw HTML, unvalidated URLs) is a
  bug.
- **Admin auth.** `/admin` shows import history and row counts, and changes
  nothing. Sign-in is a form at `/admin/login` that takes `ADMIN_TOKEN`; the
  token is never read from an address. The session cookie holds only an expiry
  time (12 hours) signed with `SESSION_SECRET`, and is `HttpOnly`,
  `SameSite=Strict`, `Path=/admin` and, in production, `Secure`. Changing either
  secret ends every session. In production, sign-in is refused while
  `SESSION_SECRET` is unset. Each address gets five tries, then one every three
  minutes. Before this, the token was accepted as `/admin?key=` and could reach
  access logs, so any token used that way should be replaced.
- **Requests from other sites.** The two routes that accept a POST
  (`/admin/login`, `/api/chips/click`) refuse one sent by another origin.
- **Secrets.** No credentials belong in the repo. `.env` is gitignored;
  `.env.example` contains placeholders only. Production secrets live in fly.io
  secrets and Neon.
- **Dependency and supply-chain issues** in `package.json`/`pnpm-lock.yaml`.

## Out of scope

- Denial-of-service and volumetric findings (pages and the API are rate-limited
  per address, but this is a hobby deployment).
- Issues in marthastewart.tv or other third-party services this project links
  to or fetches public metadata from.

## Reporting

Open a GitHub issue for non-sensitive reports. For anything sensitive, use
GitHub's private vulnerability reporting on this repository. We aim to respond
within a week.
