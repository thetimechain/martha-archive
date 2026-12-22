import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Hono } from "hono";
import { env } from "../lib/env.js";
import { memoizeWithTtl } from "../lib/cache.js";
import { mobileRoute } from "./mobile.js";

// Serves /static/m/sw.js with __CACHE_VERSION__ replaced by a hash of everything the worker
// precaches, so any edit to the app shell gives clients a new cache and drops the old one.

export const mobileSwRoute = new Hono();

const FILES = ["m/sw.js", "m/style.css", "m/app.js", "favicon.svg"];

async function buildWorker() {
  const [worker = "", ...rest] = await Promise.all(FILES.map((f) => readFile(`./public/${f}`, "utf8")));
  const page = await (await mobileRoute.request("/m/")).text();
  const hash = createHash("sha256").update([worker, ...rest, page].join("\0")).digest("hex").slice(0, 10);
  return { body: worker.replaceAll("__CACHE_VERSION__", `martha-${hash}`), etag: `"${hash}"` };
}

const worker = memoizeWithTtl(buildWorker, env.NODE_ENV === "production" ? Infinity : 0);

mobileSwRoute.get("/static/m/sw.js", async (c) => {
  const { body, etag } = await worker();
  c.header("Content-Type", "application/javascript; charset=utf-8");
  c.header("ETag", etag);
  c.header("Cache-Control", "no-cache, must-revalidate");
  c.header("Service-Worker-Allowed", "/m/");
  return c.body(body);
});
