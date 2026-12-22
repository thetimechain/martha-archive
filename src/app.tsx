import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { env } from "./lib/env.js";
import { logger } from "./lib/logger.js";
import { flyClientIp, rateLimit } from "./middleware/rate-limit.js";
import { buildCsp, securityHeaders, tileOrigin } from "./middleware/security.js";
import { staticFiles } from "./middleware/static-files.js";
import { rejectInvalidPaths } from "./middleware/valid-path.js";
import { NotFoundPage } from "./views/NotFound.js";

import { homeRoute } from "./routes/home.js";
import { episodesRoute } from "./routes/episodes.js";
import { episodeDetailRoute } from "./routes/episode-detail.js";
import { showRoute } from "./routes/show.js";
import { calendarRoute } from "./routes/calendar.js";
import { collectionsRoute } from "./routes/collections.js";
import { designSystemRoute } from "./routes/design-system.js";
import { gapsRoute } from "./routes/gaps.js";
import { apiRoute } from "./routes/api.js";
import { sitemapRoute } from "./routes/sitemap.js";
import { adminRoute } from "./routes/admin.js";
import { mobileRoute } from "./routes/mobile.js";
import { mobileSwRoute } from "./routes/mobile-sw.js";
import { factsRoute } from "./routes/facts.js";
import { guestsRoute } from "./routes/guests.js";
import { peopleRoute } from "./routes/people.js";
import { placesRoute } from "./routes/places.js";
import { aboutShorthandRoute } from "./routes/about-shorthand.js";
import { todayRoute } from "./routes/today.js";
import { topicsRoute } from "./routes/topics.js";
import { chipsRoute } from "./routes/api-chips.js";

export const app = new Hono();
const production = env.NODE_ENV === "production";

app.use("*", securityHeaders({ production, csp: buildCsp({ img: [tileOrigin(env.MAP_TILE_URL)] }) }));

app.use("*", async (c, next) => {
  const id = randomUUID().slice(0, 8);
  const t0 = Date.now();
  try {
    await next();
  } finally {
    logger.info({ req_id: id, method: c.req.method, path: c.req.path, status: c.res.status, duration_ms: Date.now() - t0 }, "req");
  }
});

// Before /static/*, so the versioned service worker wins over the file on disk.
app.route("/", mobileSwRoute);

app.route("/", staticFiles({ production }));

// Pages only: /api/* has its own limit. No header means no Fly proxy, so local work is not limited.
const pageLimit = rateLimit({ burst: 300, perSecond: 5, key: flyClientIp });
app.use("*", (c, next) => (/^\/(api|health)(\/|$)/.test(c.req.path) ? next() : pageLimit(c, next)));

rejectInvalidPaths(app);

app.route("/", homeRoute);
app.route("/", episodesRoute);
app.route("/", episodeDetailRoute);
app.route("/", showRoute);
app.route("/", calendarRoute);
app.route("/", collectionsRoute);
app.route("/", designSystemRoute);
app.route("/", gapsRoute);
app.route("/", apiRoute);
app.route("/", sitemapRoute);
app.route("/", adminRoute);
app.route("/", mobileRoute);
app.route("/", factsRoute);
app.route("/", guestsRoute);
app.route("/", peopleRoute);
app.route("/", placesRoute);
app.route("/", aboutShorthandRoute);
app.route("/", todayRoute);
app.route("/", topicsRoute);
app.route("/", chipsRoute);

const wantsJson = (path: string) => path.startsWith("/api/");

app.notFound((c) => {
  if (wantsJson(c.req.path)) return c.json({ error: "not_found" }, 404);
  // The raw path, with leading slashes collapsed so the redirect cannot leave this host.
  const { pathname, search } = new URL(c.req.url);
  const trimmed = `/${pathname.replace(/^\/+|\/+$/g, "")}`;
  if (pathname.endsWith("/") && trimmed !== "/" && c.req.method === "GET") return c.redirect(trimmed + search, 301);
  return c.html(<NotFoundPage />, 404);
});

app.onError((err, c) => {
  logger.error({ err: err.message, stack: err.stack }, "unhandled");
  return wantsJson(c.req.path) ? c.json({ error: "server_error" }, 500) : c.html(<NotFoundPage />, 500);
});
