# Martha: An Archive

An unofficial, fan-made archive of Martha Stewart's television work: 12 shows,
1986 to 2024, rendered in a 1990s *Martha Stewart
Living* visual identity, with cross-referenced hubs for the **people** who
appeared on the shows and the **places** Martha visited.

**Live: <https://martha.fly.dev>**

> **Not affiliated.** This project has no connection to Martha Stewart, Martha
> Stewart Living Omnimedia, Marquee Brands, or any broadcaster. It is a
> non-commercial fan archive of broadcast *facts* — episode metadata, segment
> titles, guest and location names. It hosts no video, no transcripts, and no
> magazine content. If you are a rights-holder with a concern, open an issue
> and we will respond promptly.

## What's inside

- **Episode archive** — search and filters over every episode
  (`/episodes`), a page per show, topics, a broadcast calendar for every year,
  and `/gaps`, which says what is still missing.
- **People** (`/people`) — chefs, contributors, family members and guests in
  one directory, each with the episodes that name them.
- **Places** (`/places`, `/places/map`) — farms, bakeries, museums, gardens
  and restaurants, as a list and on a map.
- **Honest records** — every episode carries one grade, set by
  `src/lib/honesty.ts` and applied over the whole table by
  `pnpm data:regrade` (also run at the end of `pnpm data:import`):

  | Grade | Meaning |
  |---|---|
  | *Confirmed* | Two or more independent sources |
  | *One listing* | One source |
  | *Partial* | Limited sources |
  | *Date inferred* | The day is worked out, from the season calendar (title and content unknown) or from a program code |

  Placeholders show as "Untitled broadcast, <date>". Year-only dates show as the year. Template synopses are withheld and the segment list is shown instead. Originals are kept in `source_title` / `source_description`.
- **Entity pipeline** — `scripts/mst-extract-entities.mjs` builds the
  people/places dataset from curated allowlists, researched manual credits,
  and an LLM-verified extraction over episode segment rundowns
  (`data/marthastewart-tv/segments-llm.json`, with verbatim evidence lines and
  an audit trail in `data/marthastewart-tv/llm-review/`).

## Stack

- [Hono](https://hono.dev) + TypeScript JSX, fully server-rendered
- Drizzle ORM + Postgres (Neon in production)
- fly.io (`fly.toml`, app `martha`)
- Self-hosted Cormorant Garamond / Libre Caslon Text / EB Garamond

## Run locally

```bash
pnpm install

# any Postgres works; for a throwaway one:
docker run -d --name martha-pg -e POSTGRES_PASSWORD=martha \
  -e POSTGRES_DB=neondb -p 5433:5432 postgres:16
# .env: DATABASE_URL / DATABASE_URL_UNPOOLED -> your Postgres

pnpm db:migrate
pnpm data:import       # seeds episodes from data/ JSON
pnpm dev               # http://localhost:8080
```

`.env` keys: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SESSION_SECRET`,
`ADMIN_TOKEN`, `RUN_MIGRATIONS=1`, `DATA_DIR=./data` (see `.env.example`).

### A note on data completeness

This public repo ships the **code**, the **CC-BY episode dataset**, and the
**derived entity dataset**. A fresh clone is close to — but not identical to —
the live site. Concretely, after `pnpm data:import` you get:

- **2,497 episodes.** The live site has about 330 more, reconstructed from the
  marthastewart.tv catalog crawl, which is not redistributed.
- **/people and /places populate** once you additionally run
  `node scripts/mst-persist-entities.mjs` (reads the committed
  `data/marthastewart-tv/entities.json`). Entity → episode appearance links
  need the crawl-derived `episodes.mst_vhx_id` mapping, so on a fresh clone
  the hubs show entities and bios but few episode cross-links.
- **No episode thumbnails** (`public/episode-images/`) — they are not
  in git. `scripts/pull-photos.sh` copies them from the live site if you can
  sign in to its fly app. `pnpm db:fixture` adds a small invented catalog to a
  local database, so that every page has something to show.

The raw marthastewart.tv catalog crawl (`data/marthastewart-tv/raw/`,
`videos.json`, `items.json`, …) requires your own marthastewart.tv
subscription — see `scripts/mst-crawl.mjs` and `docs/data-sources.md`.

## Extending the people/places dataset

- **New recurring contributor** → add to `PEOPLE` in
  `scripts/mst-extract-entities.mjs` (aliases + researched `role`).
- **New researched business** → add to `CURATED_PLACES` with a `role`.
- **Chef known only by signature dish** → add a `MANUAL_CREDITS` entry.
- False positives → `NAME_STOP` / `PLACE_STOP` sets.

Note: **re-running the extractor requires the non-redistributed crawl**
(`data/marthastewart-tv/items.json` + `raw/`), so outside contributors should
submit allowlist edits by PR without re-running — a maintainer regenerates
`entities.json` and re-persists. `node scripts/mst-persist-entities.mjs`
(which loads the committed `entities.json` into Postgres) works on any clone.

## Licensing

- **Code:** [MIT](LICENSE)
- **Data** (`data/*.json`, descriptive prose): [CC BY 4.0](LICENSE-DATA).
  Bare facts (titles, dates, names) are not copyrightable and are free to
  reuse regardless.

## Deploy

```bash
scripts/pull-photos.sh   # once per clone: the photographs are not in git
scripts/deploy.sh        # from the latest main, with a clean tree
```

A deploy ships whatever is in `public/episode-images`, so one from a fresh clone would remove every photograph from the site. `deploy.sh` compares the count with the live site and refuses. Migrations run first, as fly's release command; if one fails, the release stops and the old version keeps serving.

After a deploy that changes how records are matched or graded, run the compiled scripts once in the production machine. Take a Neon snapshot first. Both are safe to repeat, and `rematch.js` only prints what it would do until given `--apply`:

```bash
fly ssh console --app martha -C "node dist/import/rematch.js"
fly ssh console --app martha -C "node dist/import/rematch.js --apply"
fly ssh console --app martha -C "node dist/import/regrade.js"
fly apps restart martha   # pages keep counts and the search index in memory
```

Then check the live site: `BASE_URL=https://martha.fly.dev pnpm test:ops` and `test:a11y`. To go back, `fly releases --app martha --image` lists earlier images for `fly deploy --image`.

CI (`.github/workflows/ci.yml`) runs two jobs on every pull request: typecheck, unit tests, budgets and build; and a browser job with Postgres that runs the op scripts and axe.

No map key is needed: tiles default to OpenStreetMap. Set `MAP_TILE_URL` (plus attribution and max zoom) to use another provider; the CSP follows it.

## Tests

```bash
pnpm check           # everything below at once, against a running `pnpm dev`
pnpm test            # unit (vitest)
pnpm test:budgets    # gzip budgets for static assets (budgets.json)
pnpm dev &           # then, against http://127.0.0.1:8080 (or BASE_URL):
pnpm test:ops        # tests/ops/*.ops: scripts of driver operations
pnpm test:a11y       # axe, WCAG 2.1 AA, every kind of page at two widths
pnpm driver "goto /episodes" "type css:#q pie" state tree   # look around like the tests do
```

`tools/driver.ts` exposes a small fixed set of operations (after expo/exact), listed by `pnpm driver help`. A new behavior gets a new `tests/ops/<name>.ops`, one operation per line. Put `# @nojs` or `# @mobile` on its own line to change the browser.

## Security

Every response carries:
- a Content-Security-Policy with no inline scripts (`src/middleware/security.ts`)
- `nosniff`
- `Referrer-Policy`
- `Permissions-Policy`
- HSTS in production

Event handlers go in script files; the mobile app uses `data-action` attributes with one delegated listener. Leaflet is vendored in `public/vendor/leaflet`.
