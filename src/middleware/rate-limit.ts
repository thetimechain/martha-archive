import type { Context, MiddlewareHandler } from "hono";

type Bucket = { tokens: number; at: number };
type Options = {
  /** Requests allowed at once. */
  burst: number;
  /** Requests regained per second. */
  perSecond: number;
  /** Who is counted. A null key is not limited. */
  key?: (c: Context) => string | null;
  now?: () => number;
};

/** Fly's proxy sets this header itself, so unlike X-Forwarded-For a client cannot choose it. */
export function flyClientIp(c: Context): string | null {
  return c.req.header("Fly-Client-IP") ?? null;
}

/** A token bucket per client, held in this process. */
export function rateLimit({ burst, perSecond, key = (c) => flyClientIp(c) ?? "unknown", now = Date.now }: Options): MiddlewareHandler {
  const buckets = new Map<string, Bucket>();
  const refilledAfterMs = (burst / perSecond) * 1000;
  setInterval(() => {
    for (const [k, b] of buckets) if (now() - b.at > refilledAfterMs) buckets.delete(k);
  }, 60_000).unref();

  return async (c, next) => {
    const k = key(c);
    if (k === null) return next();
    const t = now();
    const b = buckets.get(k) ?? { tokens: burst, at: t };
    b.tokens = Math.min(burst, b.tokens + ((t - b.at) / 1000) * perSecond);
    b.at = t;
    buckets.set(k, b);
    if (b.tokens < 1) {
      const wait = Math.ceil((1 - b.tokens) / perSecond);
      c.header("Retry-After", String(wait));
      return c.req.path.startsWith("/api/")
        ? c.json({ error: "rate_limited", retry_after: wait }, 429)
        : c.text(`Too many requests. Try again in ${wait} seconds.\n`, 429);
    }
    b.tokens -= 1;
    return next();
  };
}
