import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { runMigrations } from "./db/migrations.js";
import { env } from "./lib/env.js";
import { logger } from "./lib/logger.js";

// A failure here rejects, so the process exits before it can serve pages from an old schema.
if (env.RUN_MIGRATIONS) {
  await runMigrations();
  logger.info("migrations applied");
}

serve({ fetch: app.fetch, port: env.PORT, hostname: "0.0.0.0" }, ({ port }) => logger.info({ port, node_env: env.NODE_ENV }, "server up"));
