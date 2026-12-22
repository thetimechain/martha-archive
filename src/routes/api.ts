import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { Hono, type Context } from "hono";
import { etag } from "hono/etag";
import { fetchEpisodePage, fetchLastImport, fetchRowCounts } from "../db/queries.js";
import { buildHref, parseEpisodeQuery, calcLastPage } from "../lib/query.js";
import { apiCache, memoizeWithTtl } from "../lib/cache.js";
import { logger } from "../lib/logger.js";
import { rateLimit } from "../middleware/rate-limit.js";
import { sql } from "../db/client.js";

export const apiRoute = new Hono();

apiRoute.use("/api/*", rateLimit({ burst: 60, perSecond: 1 }));

// Hashes the body, so the tag changes whenever the answer does.
apiRoute.use("/api/episodes", etag({ weak: true }));

apiRoute.get("/api/episodes", async (c) => {
  const params = parseEpisodeQuery(c.req.queries());
  const cacheKey = buildHref(params);
  let payload = apiCache.get(cacheKey);
  if (!payload) {
    const [result, lastImport] = await Promise.all([fetchEpisodePage(params), fetchLastImport()]);
    payload = {
      episodes: result.episodes.map((e) => ({
        id: e.id,
        title: e.title,
        show_slug: e.show_slug,
        show_name: e.show_name,
        season: e.season,
        episode_number: e.is_placeholder ? null : e.episode_number,
        // The 1st of the month stands in for a day nobody recorded; it is never given out as a date.
        air_date: e.air_precision === "day" ? e.air_date : null,
        air_year: e.air_year,
        air_month: e.air_precision === "year" ? null : e.air_month,
        air_precision: e.air_precision,
        description: e.description,
        confidence: e.confidence,
        grade: e.grade,
        untitled: e.is_placeholder,
        single_source: e.single_source,
      })),
      total: result.total,
      page: params.page,
      page_size: params.pageSize,
      last_page: calcLastPage(result.total, params.pageSize),
      facets: result.facets,
      import_run_id: lastImport?.id ?? null,
    };
    apiCache.set(cacheKey, payload);
  }
  c.header("Cache-Control", "public, max-age=60");
  return c.json(payload);
});

// Place detail + appearances, used by /places/map's bottom-sheet drawer.
apiRoute.get("/api/places/:slug", async (c) => {
  const slug = c.req.param("slug");
  const [placeRows, eps] = await Promise.all([
    sql<Array<{ slug: string; name: string; kind: string; role: string | null; mentions: number }>>`
      SELECT slug, name, kind, role, mentions
      FROM mst_entities
      WHERE entity_type = 'place' AND slug = ${slug}
      LIMIT 1
    `,
    sql<Array<{
      id: string; title: string; season: number | null; air_year: number | null;
      photo_url: string | null; show_name: string | null;
    }>>`
      SELECT e.id, e.title, e.season, e.air_year, e.photo_url, e.show_name
      FROM mst_episode_entities mee
      JOIN episodes e ON e.id = mee.episode_id
      WHERE mee.entity_slug = ${slug}
      ORDER BY COALESCE(e.air_date, make_date(COALESCE(e.air_year, 1993), COALESCE(e.air_month, 1), 1)) DESC NULLS LAST
      LIMIT 5
    `,
  ]);

  if (!placeRows.length) return c.json({ error: "not found" }, 404);
  const place = placeRows[0]!;

  c.header("Cache-Control", "public, max-age=300, s-maxage=3600");
  return c.json({ ...place, episodes: eps });
});

apiRoute.get("/health", (c) => c.json({ ok: true, ts: Date.now() }));

const databaseHealth = async (c: Context) => {
  try {
    // The counts are held for a few minutes, so ask the database something now.
    await sql`SELECT 1`;
    const [counts, lastImport] = await Promise.all([fetchRowCounts(), fetchLastImport()]);
    return c.json({
      status: "ok",
      db: "ok",
      last_import_at: lastImport?.finishedAt?.toISOString() ?? null,
      row_counts: counts,
      import_run_id: lastImport?.id ?? null,
    });
  } catch (e) {
    logger.error({ err: (e as Error).message }, "database health check failed");
    return c.json({ status: "degraded", db: "unreachable" }, 503);
  }
};
apiRoute.get("/health/db", databaseHealth);
apiRoute.get("/api/health", databaseHealth);

// ---------------------------------------------------------------------------
// GET /api/episodes/compact
// Returns all episodes as a compact JSON array for client-side search.
// In-memory cache (10 min). Gzip when client sends Accept-Encoding: gzip.
// ---------------------------------------------------------------------------

const compactPayload = memoizeWithTtl(async () => {
  const rows = await sql`
    SELECT e.id, e.show_slug, e.show_name, e.season,
           CASE WHEN e.is_placeholder THEN NULL ELSE e.episode_number END AS episode_number,
           e.title, CASE WHEN e.air_precision = 'day' THEN e.air_date::text END AS air_date, e.air_year, CASE WHEN e.air_precision <> 'year' THEN e.air_month END AS air_month, e.air_precision, e.runtime_minutes,
           e.description, e.photo_url, e.confidence, e.grade, e.is_placeholder AS untitled, e.provenance,
           e.mst_canonical_url, e.streaming,
           COALESCE((SELECT json_agg(tag ORDER BY tag) FROM episode_tags WHERE episode_id = e.id), '[]') AS tags,
           COALESCE((SELECT json_agg(topic ORDER BY topic) FROM episode_topics WHERE episode_id = e.id), '[]') AS topics,
           COALESCE((SELECT json_agg(theme ORDER BY theme) FROM episode_themes WHERE episode_id = e.id), '[]') AS themes,
           COALESCE((SELECT json_agg(name ORDER BY position) FROM episode_guests WHERE episode_id = e.id), '[]') AS guests,
           COALESCE((SELECT json_agg(name ORDER BY position) FROM episode_recipes WHERE episode_id = e.id), '[]') AS recipes
    FROM episodes e
    ORDER BY e.show_slug, e.season, e.episode_number
  `;

  const raw = new Uint8Array(Buffer.from(JSON.stringify(rows)));
  return { raw, gzipped: new Uint8Array(await promisify(gzip)(raw)) };
}, 10 * 60 * 1000);

apiRoute.get("/api/episodes/compact", async (c) => {
  const { raw, gzipped } = await compactPayload();
  c.header("Content-Type", "application/json; charset=utf-8");
  c.header("Cache-Control", "public, max-age=600");
  c.header("Vary", "Accept-Encoding");
  if (!(c.req.header("Accept-Encoding") ?? "").includes("gzip")) return c.body(raw);
  c.header("Content-Encoding", "gzip");
  return c.body(gzipped);
});
