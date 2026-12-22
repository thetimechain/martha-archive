import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { fetchBrowse, fetchCollections } from "./db/pages/browse.js";
import { fetchDirectory } from "./db/pages/people.js";
import { runMigrations } from "./db/migrations.js";
import { env } from "./lib/env.js";
import { logger } from "./lib/logger.js";

// A failure here rejects, so the process exits before it can serve pages from an old schema.
if (env.RUN_MIGRATIONS) {
  await runMigrations();
  logger.info("migrations applied");
}

// Search, topics and collections read an index held in memory. Building it takes a second or two on a small
// machine, and every early reader would wait on it. A database that is slow or away does not keep the server down.
const WARM_LIMIT_MS = 8000;
const started = performance.now();
const warm = Promise.all([fetchBrowse(), fetchCollections(), fetchDirectory()]).then(
  () => logger.info({ ms: Math.round(performance.now() - started) }, "index ready"),
  (err) => logger.warn({ err }, "index not built; the first reader who needs it will wait"),
);
await Promise.race([warm, new Promise((resolve) => setTimeout(resolve, WARM_LIMIT_MS))]);

serve({ fetch: app.fetch, port: env.PORT, hostname: "0.0.0.0" }, ({ port }) => logger.info({ port, node_env: env.NODE_ENV }, "server up"));
