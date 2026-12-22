import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { migrationClient } from "./client.js";

/** Applies pending migrations from ./drizzle. Rejects when one fails. */
export async function runMigrations() {
  const sql = migrationClient();
  try {
    await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  } finally {
    await sql.end();
  }
}
