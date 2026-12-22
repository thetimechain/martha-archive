import { statSync } from "node:fs";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { etag } from "hono/etag";

const YEAR = "public, max-age=31536000, immutable";
const MONTH = "public, max-age=2592000";

/**
 * Layout adds ?v=<hash of the files> to the URLs it owns, and a font never changes under its name.
 * Everything without either is revalidated on each use. Development always revalidates, because
 * the hash is taken once, at startup.
 */
export function cacheControlFor(path: string, versioned: boolean, production: boolean): string {
  if (!production) return "no-cache";
  if (versioned || path.endsWith(".woff2")) return YEAR;
  return /\.(png|jpe?g|webp|avif|gif|svg)$/.test(path) ? MONTH : "no-cache";
}

/** public/ at /static/, with an ETag so that revalidating costs a 304. */
export function staticFiles({ production, root = "./public" }: { production: boolean; root?: string }) {
  const files = new Hono();
  files.use(
    "/static/*",
    etag(),
    serveStatic({
      root,
      rewriteRequestPath: (p) => p.replace(/^\/static/, ""),
      onFound: (path, c) => {
        const { size, mtimeMs } = statSync(path);
        c.header("ETag", `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`);
        c.header("Cache-Control", cacheControlFor(c.req.path, !!c.req.query("v"), production));
      },
    }),
  );
  return files;
}
