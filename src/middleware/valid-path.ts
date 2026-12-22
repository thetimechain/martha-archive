import type { Hono } from "hono";
import { isSlug, parseMonthDay, parseYear } from "../lib/params.js";

const RULES: Array<[path: string, valid: (value: string) => unknown]> = [
  ["/episodes/:value", isSlug],
  ["/shows/:value", isSlug],
  ["/people/:value", isSlug],
  ["/places/:value", isSlug],
  ["/topics/:value", isSlug],
  ["/collections/:value", isSlug],
  ["/api/places/:value", isSlug],
  ["/today/:value", parseMonthDay],
  ["/calendar/:value", parseYear],
];

/** Answers 404 for a path no record can have, before any query runs. */
export function rejectInvalidPaths(app: Hono) {
  for (const [path, valid] of RULES) {
    app.use(path, async (c, next) => (valid(c.req.param("value") ?? "") ? next() : c.notFound()));
  }
}
