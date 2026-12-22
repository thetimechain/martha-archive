import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Reads a real, imported database: `pnpm test:db`. The failing import below rolls back.
vi.hoisted(() => {
  if (!process.env.DB_TESTS) process.env.DATABASE_URL ??= "postgres://nobody@127.0.0.1:9/none";
});
const { app } = await import("../../src/app.js");
const { sql, migrationClient } = await import("../../src/db/client.js");
const { runImport } = await import("../../src/import/run.js");
const { mergePeople } = await import("../../src/db/queries.js");

const json = async (path: string) => (await (await app.request(path)).json()) as any;

describe("mergePeople", () => {
  it("counts an episode found in both sources once, and matches a guest by slugified name", () => {
    const [p, ...rest] = mergePeople(
      [{ slug: "conan-obrien", name: "Conan O'Brien", kind: "guest", role: null, episodes: ["a", "b"], shows: ["x"] }],
      [{ name: "Conan O’Brien", role: "comedian", episodes: ["b", "c"], shows: ["y"] }],
    );
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ slug: "conan-obrien", total: 3, mst_count: 2, guest_count: 2, shows: ["x", "y"], role: "comedian" });
  });
  it("folds an alias into the person it names", () => {
    const people = mergePeople(
      [
        { slug: "martha-kostyra", name: "Martha Kostyra", kind: "family", role: null, episodes: ["b"], shows: [] },
        { slug: "mrs-kostyra", name: "Mrs. Kostyra", kind: "family", role: null, episodes: ["a"], shows: [] },
      ],
      [],
    );
    expect(people).toMatchObject([{ slug: "mrs-kostyra", name: "Mrs. Kostyra", total: 2 }]);
  });
});

describe.skipIf(!process.env.DB_TESTS)("against the database", () => {
  let pg: ReturnType<typeof migrationClient>;
  beforeAll(() => void (pg = migrationClient()));
  afterAll(() => Promise.all([pg.end(), sql.end()]));

  it("filters and counts by grade", async () => {
    const facet = (await json("/api/episodes")).facets.confidences as { value: string; count: number }[];
    expect(facet.map((f) => f.value)).toEqual(["confirmed", "single", "partial", "inferred"]);
    for (const f of facet) {
      const r = await json(`/api/episodes?confidence=${f.value}`);
      expect(r.total).toBe(f.count);
      expect(r.episodes.every((e: any) => e.grade === f.value)).toBe(true);
    }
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
