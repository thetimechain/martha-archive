# Martha: An Archive

A fan-made index of Martha Stewart's television work. Hono renders TSX on the server from Postgres; there is no client framework. Live at martha.fly.dev (fly app `martha`, Neon Postgres).

## Check your work

`pnpm check` runs typecheck, unit tests, budgets, browser scripts and axe in parallel against `BASE_URL` (default `http://127.0.0.1:8080`, so have `pnpm dev` running). README has the local setup. Then look at what you changed: `pnpm driver "goto /people" "screenshot out.png"`, at 1280 and at 390 wide.

New behavior gets a line in `tests/ops/*.ops`; a new rule about data gets a unit test.

## What the code cannot tell you

- **Honesty is the product.** 1,107 episodes are known only as "a broadcast happened around this date". `src/lib/honesty.ts` grades every record, and `is_placeholder`, `air_precision` and `grade` decide what a page may state. A guess shown as fact has been the most common bug here. Numbers in copy come from queries, never from memory.
- **Video codes are not episode numbers.** For Martha Stewart Living seasons 5 to 9, "Episode 253V" is week 25, day 3. Matching it to episode 253 once put the wrong photo and link on 379 episodes. Air date is the key; see `src/import/rematch.ts`. The older `scripts/mst-match*.mjs` still have the mistake: do not run them.
- **Credits are not appearances.** Rows in `mst_episode_entities` come from segment names, so "Alexis' Cake" credits Alexis Stewart without putting her on screen. Word pages accordingly.
- **Regrade after any data change** (`pnpm data:regrade`). It recomputes titles, grades and withheld synopses for every row, so an edit it does not know about is undone.
- **Photos are not in git.** `public/episode-images` is ignored but the site needs it, and `fly deploy` ships whatever is on disk. Deploying from a clean clone removes every photo from the site. README, "Deploy", has the steps.
- **The production image has no tsx and no `src/`.** Anything that must run there has to compile to `dist/`.

## Conventions

- Pages work without JavaScript; scripts only add to them. The CSP blocks inline scripts and handlers, and any image host not listed in `src/middleware/security.ts`.
- Shared pieces: `Layout`, `PageHead`, `EpisodeCard` and `EpisodeList` in `src/views/components`, styles in `public/styles/site.css`, colors in `tokens.css`. A page's own styles go in its own stylesheet, passed to `Layout` as `styles`.
- An episode without a photo gets the typographic card, never a stand-in picture.
- Copy is calm, plain and in sentence case. `data/1990s-martha-stewart-design-system.md`, section 6, sets the voice.
- Merging and deploying are the owner's call.
