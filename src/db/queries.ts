import { asc, desc } from "drizzle-orm";
import { db, sql as pg } from "./client.js";
import {
  shows,
  importRuns,
} from "./schema.js";
import { memoizeWithTtl } from "../lib/cache.js";
import { GRADES, GRADE_LABEL, type Grade } from "../lib/honesty.js";
import { likeContains } from "../lib/params.js";
import type { EpisodeQuery } from "../lib/query.js";

export type FacetEntry = { value: string; label: string; count: number };
export type Facets = {
  shows: FacetEntry[];
  seasons: FacetEntry[];
  years: FacetEntry[];
  topics: FacetEntry[];
  themes: FacetEntry[];
  tags: FacetEntry[];
  confidences: FacetEntry[];
};

export type EpisodeRow = {
  id: string;
  show_slug: string;
  show_id: number | null;
  show_name: string | null;
  season: number | null;
  episode_number: number | null;
  title: string;
  air_date_raw: string | null;
  air_date: string | null;
  air_year: number | null;
  air_month: number | null;
  air_precision: string | null;
  runtime_minutes: number | null;
  network: string | null;
  streaming: string[] | null;
  description: string | null;
  confidence: string;
  single_source: boolean;
  sources: string[] | null;
  photo_url: string | null;
  photo_url_source: string | null;
  mst_vhx_id: number | null;
  mst_canonical_slug: string | null;
  mst_canonical_url: string | null;
  mst_match_score: string | null;
  mst_duration_seconds: number | null;
  provenance: string;
  grade: Grade;
  is_placeholder: boolean;
  synopsis_generated: boolean;
  number_disputed: boolean;
  source_title: string | null;
  source_description: string | null;
};

export type EpisodePageResult = {
  episodes: EpisodeRow[];
  total: number;
  facets: Facets;
};

// Build a postgres-js WHERE clause fragment by composing pg`...` fragments.
function whereFor(p: EpisodeQuery, omit?: keyof EpisodeQuery) {
  const parts: any[] = [];
  if (p.show.length && omit !== "show") parts.push(pg`e.show_slug IN ${pg(p.show)}`);
  if (p.season !== undefined && omit !== "season") parts.push(pg`e.season = ${p.season}`);
  if (p.year !== undefined && omit !== "year") parts.push(pg`e.air_year = ${p.year}`);
  if (p.confidence && omit !== "confidence") parts.push(pg`e.grade = ${p.confidence}`);
  if (p.q && omit !== "q") {
    const t = likeContains(p.q);
    parts.push(pg`(e.title ILIKE ${t} OR e.description ILIKE ${t})`);
  }
  if (p.guest && omit !== "guest") {
    const t = likeContains(p.guest);
    parts.push(pg`EXISTS (SELECT 1 FROM episode_guests g WHERE g.episode_id = e.id AND g.name ILIKE ${t})`);
  }
  if (p.topic.length && omit !== "topic") {
    parts.push(pg`(SELECT count(DISTINCT topic) FROM episode_topics et WHERE et.episode_id = e.id AND et.topic IN ${pg(p.topic)}) = ${p.topic.length}`);
  }
  if (p.theme.length && omit !== "theme") {
    parts.push(pg`(SELECT count(DISTINCT theme) FROM episode_themes et WHERE et.episode_id = e.id AND et.theme IN ${pg(p.theme)}) = ${p.theme.length}`);
  }
  if (p.tag.length && omit !== "tag") {
    parts.push(pg`(SELECT count(DISTINCT tag) FROM episode_tags et WHERE et.episode_id = e.id AND et.tag IN ${pg(p.tag)}) = ${p.tag.length}`);
  }
  if (!parts.length) return pg`WHERE TRUE`;
  let out = pg`WHERE ${parts[0]}`;
  for (let i = 1; i < parts.length; i++) out = pg`${out} AND ${parts[i]}`;
  return out;
}

function orderClause(p: EpisodeQuery) {
  switch (p.sort) {
    case "date-asc":
      return pg`ORDER BY e.air_date ASC NULLS LAST, e.show_slug, e.season, e.episode_number`;
    case "show":
      return pg`ORDER BY e.show_slug, e.season NULLS LAST, e.episode_number NULLS LAST, e.air_date`;
    case "title":
      return pg`ORDER BY e.title`;
    case "date-desc":
    default:
      return pg`ORDER BY e.air_date DESC NULLS LAST, e.show_slug, e.season DESC NULLS LAST, e.episode_number DESC NULLS LAST`;
  }
}

export async function fetchEpisodePage(p: EpisodeQuery): Promise<EpisodePageResult> {
  const where = whereFor(p);
  const order = orderClause(p);

  const totalRows = await pg<Array<{ c: number }>>`SELECT count(*)::int AS c FROM episodes e ${where}`;
  const total = totalRows[0]?.c ?? 0;

  const offset = (p.page - 1) * p.pageSize;
  const items = await pg<EpisodeRow[]>`
    SELECT e.*
    FROM episodes e
    ${where}
    ${order}
    LIMIT ${p.pageSize} OFFSET ${offset}
  `;

  const facets = await fetchFacets(p);
  return { episodes: items, total, facets };
}

export async function fetchFacets(p: EpisodeQuery): Promise<Facets> {
  const showsW = whereFor(p, "show");
  const yearW = whereFor(p, "year");
  const topicW = whereFor(p, "topic");
  const themeW = whereFor(p, "theme");
  const tagW = whereFor(p, "tag");
  const confW = whereFor(p, "confidence");

  const [showsFacet, yearsFacet, topicsFacet, themesFacet, tagsFacet, confidenceFacet] = await Promise.all([
    pg<Array<{ slug: string; name: string; c: number }>>`
      SELECT s.slug, s.name, count(*)::int as c
      FROM episodes e LEFT JOIN shows s ON s.slug = e.show_slug
      ${showsW}
      GROUP BY s.slug, s.name
      ORDER BY c DESC
    `,
    pg<Array<{ y: number; c: number }>>`
      SELECT e.air_year AS y, count(*)::int as c
      FROM episodes e
      ${yearW}
      AND e.air_year IS NOT NULL
      GROUP BY e.air_year ORDER BY e.air_year DESC
    `,
    pg<Array<{ topic: string; c: number }>>`
      SELECT et.topic, count(DISTINCT e.id)::int as c
      FROM episodes e JOIN episode_topics et ON et.episode_id = e.id
      ${topicW}
      GROUP BY et.topic ORDER BY c DESC LIMIT 60
    `,
    pg<Array<{ theme: string; c: number }>>`
      SELECT et.theme, count(DISTINCT e.id)::int as c
      FROM episodes e JOIN episode_themes et ON et.episode_id = e.id
      ${themeW}
      GROUP BY et.theme ORDER BY c DESC LIMIT 60
    `,
    pg<Array<{ tag: string; c: number }>>`
      SELECT et.tag, count(DISTINCT e.id)::int as c
      FROM episodes e JOIN episode_tags et ON et.episode_id = e.id
      ${tagW}
      GROUP BY et.tag ORDER BY c DESC LIMIT 60
    `,
    pg<Array<{ grade: Grade; c: number }>>`
      SELECT e.grade, count(*)::int as c
      FROM episodes e
      ${confW}
      AND e.grade IS NOT NULL
      GROUP BY e.grade
    `,
  ]);

  let seasonsFacet: Array<{ season: number; c: number }> = [];
  if (p.show.length === 1) {
    const seasonW = whereFor(p, "season");
    seasonsFacet = await pg<Array<{ season: number; c: number }>>`
      SELECT e.season, count(*)::int as c
      FROM episodes e
      ${seasonW}
      AND e.season IS NOT NULL
      GROUP BY e.season ORDER BY e.season
    `;
  }

  return {
    shows: showsFacet.map((r) => ({ value: r.slug ?? "", label: r.name ?? r.slug ?? "Unknown", count: Number(r.c) })),
    seasons: seasonsFacet.map((r) => ({ value: String(r.season), label: `Season ${r.season}`, count: Number(r.c) })),
    years: yearsFacet.map((r) => ({ value: String(r.y), label: String(r.y), count: Number(r.c) })),
    topics: topicsFacet.map((r) => ({ value: r.topic, label: r.topic, count: Number(r.c) })),
    themes: themesFacet.map((r) => ({ value: r.theme, label: r.theme, count: Number(r.c) })),
    tags: tagsFacet.map((r) => ({ value: r.tag, label: r.tag, count: Number(r.c) })),
    confidences: GRADES.flatMap((g) => {
      const row = confidenceFacet.find((r) => r.grade === g);
      return row ? [{ value: g, label: GRADE_LABEL[g], count: Number(row.c) }] : [];
    }),
  };
}

/** Titled episodes and calendar-placed placeholders per show (placeholders are never counted as documented). */
export async function fetchShowCoverage(): Promise<Map<string, { titled: number; placeholders: number }>> {
  const rows = await pg<Array<{ show_slug: string; titled: number; placeholders: number }>>`
    SELECT show_slug,
           COUNT(*) FILTER (WHERE NOT is_placeholder)::int AS titled,
           COUNT(*) FILTER (WHERE is_placeholder)::int AS placeholders
    FROM episodes GROUP BY show_slug`;
  return new Map(rows.map((r) => [r.show_slug, { titled: r.titled, placeholders: r.placeholders }]));
}

export async function fetchShows() {
  return db.select().from(shows).orderBy(asc(shows.sortOrder), asc(shows.name));
}

export async function fetchCalendarYearsAvailable(): Promise<number[]> {
  const rows = await pg<Array<{ y: number }>>`
    SELECT DISTINCT EXTRACT(YEAR FROM air_date)::int AS y
    FROM mss_calendar_entries ORDER BY y
  `;
  return rows.map((r) => Number(r.y));
}

// Every page's footer reads these two, and they change only when an import runs.
const FOOTER_TTL_MS = 3 * 60 * 1000;

export const fetchLastImport = memoizeWithTtl(async () => {
  const rows = await db.select().from(importRuns).orderBy(desc(importRuns.id)).limit(1);
  return rows[0] ?? null;
}, FOOTER_TTL_MS);

export const fetchRowCounts = memoizeWithTtl(async (): Promise<Record<string, number>> => {
  const r = await pg<Array<{ t: string; c: number }>>`
    SELECT 'shows' as t, count(*)::int as c FROM shows UNION ALL
    SELECT 'episodes', count(*)::int FROM episodes UNION ALL
    SELECT 'episodes_titled', count(*)::int FROM episodes WHERE NOT is_placeholder UNION ALL
    SELECT 'episode_guests', count(*)::int FROM episode_guests UNION ALL
    SELECT 'episode_recipes', count(*)::int FROM episode_recipes UNION ALL
    SELECT 'episode_topics', count(*)::int FROM episode_topics UNION ALL
    SELECT 'episode_themes', count(*)::int FROM episode_themes UNION ALL
    SELECT 'episode_tags', count(*)::int FROM episode_tags UNION ALL
    SELECT 'msl_segments', count(*)::int FROM msl_segments UNION ALL
    SELECT 'mss_calendar_entries', count(*)::int FROM mss_calendar_entries UNION ALL
    SELECT 'palette_colors', count(*)::int FROM palette_colors
  `;
  const out: Record<string, number> = {};
  for (const row of r) out[row.t] = Number(row.c);
  return out;
}, FOOTER_TTL_MS);
