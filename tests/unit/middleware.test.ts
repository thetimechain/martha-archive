import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { memoizeWithTtl } from "../../src/lib/cache.js";
import { flyClientIp, rateLimit } from "../../src/middleware/rate-limit.js";
import { sameOriginOnly } from "../../src/middleware/same-origin.js";
import { cacheControlFor, staticFiles } from "../../src/middleware/static-files.js";

describe("rateLimit", () => {
  it("counts each client apart, refills over time and says when to return", async () => {
    let t = 0;
    const app = new Hono();
    app.use(rateLimit({ burst: 2, perSecond: 1 / 10, now: () => t }));
    app.get("/", (c) => c.text("ok"));
    const get = (ip: string) => app.request("/", { headers: { "Fly-Client-IP": ip } });
    expect([(await get("a")).status, (await get("a")).status]).toEqual([200, 200]);
    const limited = await get("a");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("10");
    expect((await get("b")).status).toBe(200);
    t = 10_000;
    expect((await get("a")).status).toBe(200);
  });
  it("does not limit when the key is null", async () => {
    const app = new Hono();
    app.use(rateLimit({ burst: 1, perSecond: 1, key: flyClientIp }));
    app.get("/", (c) => c.text("ok"));
    for (let i = 0; i < 5; i++) expect((await app.request("/")).status).toBe(200);
  });
});

describe("sameOriginOnly", () => {
  const app = new Hono();
  app.post("/", sameOriginOnly, (c) => c.text("ok"));
  const post = async (headers: Record<string, string>) => (await app.request("/", { method: "POST", headers: { Host: "martha.fly.dev", ...headers } })).status;

  it("accepts the site itself, although TLS ended at the proxy", async () => {
    expect(await post({ Origin: "https://martha.fly.dev", "Sec-Fetch-Site": "same-origin" })).toBe(200);
    expect(await post({ Origin: "https://martha.fly.dev" })).toBe(200);
  });
  it("refuses every other origin", async () => {
    const foreign: Record<string, string>[] = [{ Origin: "https://evil.example" }, { Origin: "null" }, { "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }];
    for (const h of foreign) expect(await post(h)).toBe(403);
  });
});

describe("static files", () => {
  it("are kept as long as their address stays true", () => {
    const year = "public, max-age=31536000, immutable";
    expect(cacheControlFor("/static/styles/base.css", true, true)).toBe(year);
    expect(cacheControlFor("/static/fonts/a.woff2", false, true)).toBe(year);
    expect(cacheControlFor("/static/episode-images/a.jpg", false, true)).toBe("public, max-age=2592000");
    expect(cacheControlFor("/static/m/app.js", false, true)).toBe("no-cache");
    expect(cacheControlFor("/static/styles/base.css", true, false)).toBe("no-cache");
  });
  it("answer 304 to a matching ETag", async () => {
    const app = staticFiles({ production: true });
    const first = await app.request("/static/favicon.svg");
    expect(first.status).toBe(200);
    const again = await app.request("/static/favicon.svg", { headers: { "If-None-Match": first.headers.get("etag")! } });
    expect(again.status).toBe(304);
    expect(again.headers.get("cache-control")).toBe("public, max-age=2592000");
  });
});

describe("memoizeWithTtl", () => {
  it("shares one fetch, keeps null, expires, and forgets a failure", async () => {
    vi.useFakeTimers();
    const fn = vi.fn<() => Promise<null>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue(null);
    const get = memoizeWithTtl(fn, 1000);
    await expect(get()).rejects.toThrow("down");
    await Promise.all([get(), get(), get()]);
    await get();
    expect(fn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1001);
    await get();
    expect(fn).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
