import type { MiddlewareHandler } from "hono";

/**
 * Refuses a request that another site made a browser send. Compares hosts, not whole origins:
 * TLS ends at Fly's proxy, so the scheme seen here is always http.
 */
export const sameOriginOnly: MiddlewareHandler = async (c, next) => {
  const site = c.req.header("Sec-Fetch-Site");
  const origin = c.req.header("Origin");
  const host = c.req.header("Host") ?? new URL(c.req.url).host;
  const foreignSite = site !== undefined && site !== "same-origin" && site !== "none";
  const foreignOrigin = origin !== undefined && (!URL.canParse(origin) || new URL(origin).host !== host);
  if (foreignSite || foreignOrigin) return c.json({ error: "cross_origin" }, 403);
  return next();
};
