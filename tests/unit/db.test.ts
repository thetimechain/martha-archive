import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Reads a real, imported database: `pnpm test:db`. The failing import below rolls back.
vi.hoisted(() => {
  if (!process.env.DB_TESTS) process.env.DATABASE_URL ??= "postgres://nobody@127.0.0.1:9/none";
});
const { app } = await import("../../src/app.js");
const { sql, migrationClient } = await import("../../src/db/client.js");
const { runImport } = await import("../../src/import/run.js");

const json = async (path: string) => (await (await app.request(path)).json()) as any;

describe.skipIf(!process.env.DB_TESTS)("against the database", () => {
  let pg: ReturnType<typeof migrationClient>;
  beforeAll(() => void (pg = migrationClient()));
  afterAll(() => Promise.all([pg.end(), sql.end()]));

  it("answers a filtered page as the first query on a new connection", async () => {
    expect((await app.request("/episodes?show=martha-bakes&topic=baking")).status).toBe(200);
  });
  it("filters and counts by grade", async () => {
    const facet = (await json("/api/episodes")).facets.confidences as { value: string; count: number }[];
    expect(facet.map((f) => f.value)).toEqual(["confirmed", "single", "partial", "inferred"]);
    for (const f of facet) {
      const r = await json(`/api/episodes?confidence=${f.value}`);
      expect(r.total).toBe(f.count);
      expect(r.episodes.every((e: any) => e.grade === f.value)).toBe(true);
    }
  });
  it("gives a full date only where the day is on record", async () => {
    const all = await json("/api/episodes/compact");
    const page = (await json("/api/episodes?show=martha-bakes&season=11")).episodes;
    for (const e of [...all, ...page]) {
      expect(e.air_date !== null).toBe(e.air_precision === "day");
      if (e.air_precision === "year") expect(e.air_month).toBeNull();
    }
    expect(all.some((e: any) => e.air_precision === "year" && e.air_year)).toBe(true);
  });
  it("reads wildcards as text and a repeated topic once", async () => {
    expect((await json("/api/episodes?q=%25%25%25")).total).toBe(0);
    expect((await json("/api/episodes?guest=_%25_")).total).toBe(0);
    const once = (await json("/api/episodes?topic=baking")).total;
    expect(once).toBeGreaterThan(0);
    expect((await json("/api/episodes?topic=baking&topic=baking")).total).toBe(once);
  });
  it("answers numbers and bytes it cannot store", async () => {
    for (const q of [`page=${"9".repeat(30)}`, "year=99999999999", "show=martha-bakes&season=99999999999", "q=%00", "guest=a%00b"]) {
      expect((await app.request(`/api/episodes?${q}`)).status).toBe(200);
    }
  });
  it("tags the API answer by its body", async () => {
    const first = await app.request("/api/episodes?q=pie");
    const tag = first.headers.get("etag")!;
    expect((await app.request("/api/episodes?q=pie", { headers: { "If-None-Match": tag } })).status).toBe(304);
    expect((await app.request("/api/episodes?q=cake")).headers.get("etag")).not.toBe(tag);
  });
  it("sends the address of a removed person or place to the directory", async () => {
    for (const [from, to] of [["/people/sean-conway", "/people"], ["/places/ft-sushi-101", "/places"]] as const) {
      const r = await app.request(from);
      expect([r.status, r.headers.get("location")]).toEqual([301, to]);
    }
    expect((await app.request("/places/nowhere-at-all")).status).toBe(404);
  });
  it("prints and publishes a month where the day is not on record", async () => {
    const html = await (await app.request("/episodes/msl-s11e071")).text();
    expect(html).toContain("October 2003");
    expect(html).toContain('"datePublished":"2003-10"');
    expect(html).not.toMatch(/October 1, 2003|2003-10-01/);
  });
  it("lists only pages worth finding in the sitemap", async () => {
    const xml = await (await app.request("/sitemap.xml")).text();
    for (const p of ["/facts", "/collections", "/people"]) expect(xml).toContain(`${p}</loc>`);
    expect(xml).not.toMatch(/<loc>[^<]*\/(today|m\/)/);
    const [placeholder] = await sql`SELECT id FROM episodes WHERE is_placeholder LIMIT 1`;
    expect(xml).not.toContain(`/episodes/${placeholder!.id}</loc>`);
  });
  it("leaves every row alone when regrade fails during an import", { timeout: 60_000 }, async () => {
    const state = async () => (await sql`
      SELECT (SELECT count(*) FROM import_runs)::int AS runs, (SELECT max(updated_at)::text FROM episodes) AS updated,
             (SELECT count(*) FROM episodes WHERE is_placeholder AND title NOT LIKE 'Untitled broadcast%')::int AS leaked`)[0];
    const before = await state();
    expect(before!.leaked).toBe(0);
    await expect(runImport(pg, () => Promise.reject(new Error("regrade broke")))).rejects.toThrow("regrade broke");
    expect(await state()).toEqual(before);
  });
});
