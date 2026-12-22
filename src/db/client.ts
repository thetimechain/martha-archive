import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { env } from "../lib/env.js";
import * as schema from "./schema.js";

// Neon pooler requires prepare:false
export const sql = postgres(env.DATABASE_URL, { prepare: false, max: 5, idle_timeout: 30 });
export const db = drizzle(sql, { schema });

export function migrationClient() {
  const u = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  // "Already exists, skipping" notices are normal on every start.
  return postgres(u, { max: 1, idle_timeout: 5, onnotice: () => {} });
}
