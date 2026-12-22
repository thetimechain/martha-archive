import { spawnSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";

// Nothing listens on this port: these requests are answered without a database, or show how the site fails.
const env = vi.hoisted(() => {
  const nowhere = "postgres://nobody@127.0.0.1:9/none";
  return Object.assign(process.env, {
    DATABASE_URL: nowhere,
    DATABASE_URL_UNPOOLED: nowhere,
    ADMIN_TOKEN: "the-token",
    SESSION_SECRET: "the-secret",
    NODE_ENV: "production",
    LOG_LEVEL: "silent",
  });
});
const { app } = await import("../../src/app.js");

const get = (path: string, headers: Record<string, string> = {}) => app.request(path, { headers });

describe("bad paths", () => {
  it("are 404s before any query", async () => {
    for (const p of ["episodes", "shows", "people", "places", "topics", "collections"]) expect((await get(`/${p}/%00`)).status).toBe(404);
    for (const p of ["/today/02-30", "/calendar/2006abc", "/calendar/99999999999"]) expect((await get(p)).status).toBe(404);
  });
  it("reach the phone app only where it has a page", async () => {
    for (const p of ["/m/", "/m/guests", "/m/episode/msl-s06e060", "/m/show/martha-bakes/s3"]) expect((await get(p)).status).toBe(200);
    for (const p of ["/m/nope", "/m/episode/%00", "/m/show/martha-bakes/x"]) expect((await get(p)).status).toBe(404);
  });
  it("lose a trailing slash without leaving the host", async () => {
    const location = async (p: string) => (await get(p)).headers.get("location");
    expect(await location("/calendar/")).toBe("/calendar");
    expect(await location("/episodes/?q=pie")).toBe("/episodes?q=pie");
    expect(await location("//evil.example/")).toBe("/evil.example");
    expect(await location("/%5Cevil.example/")).toBe("/%5Cevil.example");
  });
});

describe("errors under /api/", () => {
  it("are JSON", async () => {
    for (const [path, status] of [["/api/nope", 404], ["/api/places/%00", 404], ["/api/episodes", 500]] as const) {
      const res = await get(path);
      expect(res.status).toBe(status);
      expect(await res.json()).toHaveProperty("error");
    }
  });
  it("say the database is down without quoting its message", async () => {
    const res = await get("/api/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "degraded", db: "unreachable" });
  });
});

describe("limits and origins", () => {
  it("slows a client that asks for hundreds of pages at once", async () => {
    const statuses = new Set<number>();
    for (let i = 0; i < 310; i++) statuses.add((await get("/admin/login", { "Fly-Client-IP": "192.0.2.1" })).status);
    expect([...statuses]).toEqual([200, 429]);
  });
  it("refuses a chip click from another site", async () => {
    const res = await app.request("/api/chips/click?q=baking", { method: "POST", headers: { Origin: "https://evil.example" } });
    expect(res.status).toBe(403);
  });
});

describe("admin sign-in", () => {
  const signIn = (token: string, ip: string, headers: Record<string, string> = {}) =>
    app.request("/admin/login", { method: "POST", body: new URLSearchParams({ token }), headers: { "Fly-Client-IP": ip, ...headers } });

  it("sends a visitor to the form and ignores a key in the address", async () => {
    for (const p of ["/admin", "/admin?key=the-token"]) {
      const res = await get(p);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/admin/login");
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
  it("sets a signed, scoped cookie that opens /admin", async () => {
    const res = await signIn("the-token", "a");
    expect(res.status).toBe(303);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("admin_session="))!;
    for (const part of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/admin", "Max-Age="]) expect(cookie).toContain(part);
    expect(cookie).not.toContain("the-token");
    // Past the gate, the page needs the database, which is not there.
    expect((await get("/admin", { Cookie: cookie.split(";")[0]! })).status).toBe(500);
  });
  it("refuses a wrong token, another site, and a sixth try", async () => {
    expect((await signIn("the-token", "b", { Origin: "https://evil.example" })).status).toBe(403);
    for (let i = 0; i < 4; i++) expect((await signIn("wrong", "b")).status).toBe(401);
    const res = await signIn("the-token", "b");
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("refuses a large body, and survives a malformed one", async () => {
    expect((await signIn("x".repeat(5000), "192.0.2.41")).status).toBe(413);
    const res = await app.request("/admin/login", {
      method: "POST",
      body: "not multipart",
      headers: { "Fly-Client-IP": "192.0.2.42", "Content-Type": "multipart/form-data; boundary=x" },
    });
    expect(res.status).toBeLessThan(500);
  });

  it("has no import route", async () => {
    expect((await app.request("/admin/reimport", { method: "POST" })).status).toBe(404);
  });
});

describe("a failure at the start", () => {
  const run = (file: string, extra: Record<string, string>) =>
    spawnSync(process.execPath, ["--import", "tsx", file], { env: { ...env, ...extra }, encoding: "utf8", timeout: 20_000 });

  it("in a migration stops the server", { timeout: 30_000 }, () => {
    const r = run("src/server.tsx", { RUN_MIGRATIONS: "1", LOG_LEVEL: "info", PORT: "0" });
    expect(r.status).toBe(1);
    expect(r.stdout).not.toContain("server up");
  });
  it("in the import exits 1", { timeout: 30_000 }, () => {
    expect(run("src/import/run.ts", {}).status).toBe(1);
  });
});
