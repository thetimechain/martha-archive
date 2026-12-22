import { eq, asc, desc } from "drizzle-orm";
import { db, sql as pg } from "./client.js";
import {
  shows,
  episodeGuests,
  episodeRecipes,
  episodeTopics,
  episodeThemes,
  episodeTags,
  mslSegments,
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

export async function fetchEpisodeById(id: string): Promise<EpisodeRow | null> {
  const rows = await pg<EpisodeRow[]>`SELECT * FROM episodes WHERE id = ${id} LIMIT 1`;
  return rows[0] ?? null;
}

export async function fetchEpisodeDetail(id: string) {
  const ep = await fetchEpisodeById(id);
  if (!ep) return null;
  const showRows = ep.show_slug
    ? await pg<Array<typeof shows.$inferSelect>>`SELECT * FROM shows WHERE slug = ${ep.show_slug} LIMIT 1`
    : [];
  const show = showRows[0] ?? null;
  const [guests, recipes, topics, themes, tags, segments, entities] = await Promise.all([
    db.select().from(episodeGuests).where(eq(episodeGuests.episodeId, id)).orderBy(asc(episodeGuests.position)),
    db.select().from(episodeRecipes).where(eq(episodeRecipes.episodeId, id)).orderBy(asc(episodeRecipes.position)),
    db.select().from(episodeTopics).where(eq(episodeTopics.episodeId, id)),
    db.select().from(episodeThemes).where(eq(episodeThemes.episodeId, id)),
    db.select().from(episodeTags).where(eq(episodeTags.episodeId, id)),
    db.select().from(mslSegments).where(eq(mslSegments.episodeId, id)).orderBy(asc(mslSegments.position)),
    // People & places credited to this episode by the entity pipeline (curated allowlists,
    // manual credits, and the LLM segment extraction). `context` is the verbatim segment line.
    pg<Array<{ slug: string; name: string; kind: string; entity_type: string; context: string | null }>>`
      SELECT me.slug, me.name, me.kind, me.entity_type, mee.context
      FROM mst_episode_entities mee
      JOIN mst_entities me ON me.slug = mee.entity_slug
      WHERE mee.episode_id = ${id}
      ORDER BY me.entity_type, me.name
    `,
  ]);

  let prev: EpisodeRow | null = null;
  let next: EpisodeRow | null = null;
  if (ep.show_slug && ep.season !== null && ep.episode_number !== null) {
    const prevRows = await pg<EpisodeRow[]>`
      SELECT * FROM episodes
      WHERE show_slug = ${ep.show_slug} AND season = ${ep.season} AND episode_number < ${ep.episode_number}
      ORDER BY episode_number DESC LIMIT 1
    `;
    prev = prevRows[0] ?? null;
    const nextRows = await pg<EpisodeRow[]>`
      SELECT * FROM episodes
      WHERE show_slug = ${ep.show_slug} AND season = ${ep.season} AND episode_number > ${ep.episode_number}
      ORDER BY episode_number ASC LIMIT 1
    `;
    next = nextRows[0] ?? null;
  }

  return {
    ep: {
      ...ep,
      showSlug: ep.show_slug,
      showId: ep.show_id,
      showName: ep.show_name,
      season: ep.season,
      episodeNumber: ep.episode_number,
      airDate: ep.air_date,
      airYear: ep.air_year,
      airMonth: ep.air_month,
      airPrecision: ep.air_precision,
      runtimeMinutes: ep.runtime_minutes,
      singleSource: ep.single_source,
      grade: ep.grade,
      isPlaceholder: ep.is_placeholder,
      synopsisGenerated: ep.synopsis_generated,
      numberDisputed: ep.number_disputed,
      sourceTitle: ep.source_title,
    } as any,
    disputedWith: ep.number_disputed
      ? await pg<Array<{ id: string; title: string }>>`
          SELECT id, title FROM episodes
          WHERE show_slug = ${ep.show_slug} AND season = ${ep.season} AND episode_number = ${ep.episode_number} AND id <> ${ep.id}
          ORDER BY id`
      : [],
    show,
    guests,
    recipes,
    topics,
    themes,
    tags,
    segments,
    entities,
    prev,
    next,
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
export async function fetchShowBySlug(slug: string) {
  const rows = await db.select().from(shows).where(eq(shows.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export async function fetchShowSeasons(slug: string) {
  return pg<Array<{ season: number; ep_count: number; season_start: string | null; documented: number }>>`
    SELECT season, MIN(air_date)::text AS season_start, COUNT(*)::int AS ep_count,
           SUM(CASE WHEN grade = 'confirmed' THEN 1 ELSE 0 END)::int AS documented
    FROM episodes WHERE show_slug = ${slug} AND season IS NOT NULL
    GROUP BY season ORDER BY season
  `;
}

export async function fetchTopTags(limit = 30) {
  const rows = await pg<Array<{ tag: string; c: number }>>`
    SELECT tag, count(*)::int as c FROM episode_tags
    GROUP BY tag ORDER BY c DESC LIMIT ${limit}
  `;
  return rows.map((r) => ({ tag: r.tag, count: Number(r.c) }));
}

export async function fetchCalendarYear(year: number) {
  return pg<Array<{
    air_date: string;
    episode_id: string | null;
    title: string | null;
    ep_title: string | null;
    inferred: boolean | null;
  }>>`
    SELECT to_char(mce.air_date, 'YYYY-MM-DD') as air_date, mce.episode_id, mce.title, e.title as ep_title, e.is_placeholder as inferred
    FROM mss_calendar_entries mce
    LEFT JOIN episodes e ON e.id = mce.episode_id
    WHERE EXTRACT(YEAR FROM mce.air_date) = ${year}
    ORDER BY mce.air_date
  `;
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

export async function fetchGradeCounts(): Promise<Record<string, number>> {
  const rows = await pg<Array<{ grade: string | null; c: number }>>`SELECT grade, count(*)::int AS c FROM episodes GROUP BY grade`;
  return Object.fromEntries(rows.map((r) => [r.grade ?? "ungraded", Number(r.c)]));
}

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

export async function fetchNotableEpisodes(showSlug: string, limit = 6): Promise<EpisodeRow[]> {
  return pg<EpisodeRow[]>`
    SELECT e.* FROM episodes e
    LEFT JOIN (SELECT episode_id, count(*) as c FROM episode_tags GROUP BY episode_id) t ON t.episode_id = e.id
    WHERE e.show_slug = ${showSlug}
    ORDER BY COALESCE(t.c, 0) DESC, e.air_date DESC
    LIMIT ${limit}
  `;
}

// ─── Unified people index ────────────────────────────────────────────────────
// Pulls from `mst_entities` (vhx-derived MSL TV contributors and chefs) AND
// `episode_guests` (seed celebrity guests from MSS / Snoop / Cooking School etc.)
// into a single roster, deduped by normalized slug.

export type UnifiedPerson = {
  slug: string;
  name: string;
  kind: string;        // contributor | chef | family | guest | celebrity
  role: string | null;
  total: number;       // total appearances across sources
  mst_count: number;   // mentions in MSL TV (mst_entities)
  guest_count: number; // appearances in episode_guests
  shows: string[];     // distinct show slugs the person appeared on
};

// Second slugs for a person already filed under another.
const PERSON_ALIASES: Record<string, string> = {
  "martha-kostyra": "mrs-kostyra",
  "jacques-p-pin": "jacques-pepin",
};

function slugify(s: string): string {
  return s.toLowerCase()
    .replace(/['`’]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function canonicalSlug(rawSlug: string): string {
  return PERSON_ALIASES[rawSlug] ?? rawSlug;
}

/** Every slug filed under this one, itself included. */
function slugsFor(canonical: string): string[] {
  return [canonical, ...Object.keys(PERSON_ALIASES).filter((s) => PERSON_ALIASES[s] === canonical)];
}

type PersonSource = { slug: string; name: string; kind: string; role: string | null; episodes: string[]; shows: string[] };

/** One record per person. An episode found in both sources counts once in `total`. */
export function mergePeople(entities: PersonSource[], guests: Omit<PersonSource, "slug" | "kind">[]): UnifiedPerson[] {
  const bySlug = new Map<string, { person: Omit<UnifiedPerson, "total" | "mst_count" | "guest_count" | "shows">; mst: Set<string>; guest: Set<string>; shows: Set<string> }>();
  const entry = (slug: string, name: string, kind: string, role: string | null) => {
    const found = bySlug.get(slug) ?? { person: { slug, name, kind, role }, mst: new Set(), guest: new Set(), shows: new Set() };
    bySlug.set(slug, found);
    return found;
  };

  // Canonical slugs first, so an alias adds episodes but does not rename the person.
  const aliased = (e: PersonSource) => Number(e.slug in PERSON_ALIASES);
  for (const e of [...entities].sort((a, b) => aliased(a) - aliased(b))) {
    const p = entry(canonicalSlug(e.slug), e.name, e.kind, e.role);
    for (const id of e.episodes) p.mst.add(id);
    for (const s of e.shows) p.shows.add(s);
  }
  for (const g of guests) {
    const p = entry(canonicalSlug(slugify(g.name)), g.name, g.role && /chef|caterer|cookbook|baker/i.test(g.role) ? "chef" : "celebrity", g.role);
    for (const id of g.episodes) p.guest.add(id);
    for (const s of g.shows) p.shows.add(s);
    if ((p.person.role?.length ?? 0) < 30 && g.role) p.person.role = g.role;
  }

  return [...bySlug.values()]
    .map(({ person, mst, guest, shows }) => ({
      ...person,
      total: new Set([...mst, ...guest]).size,
      mst_count: mst.size,
      guest_count: guest.size,
      shows: [...shows],
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export async function fetchUnifiedPeople(): Promise<UnifiedPerson[]> {
  const [entities, guests] = await Promise.all([
    pg<PersonSource[]>`
      SELECT me.slug, me.name, me.kind, me.role,
        COALESCE(array_agg(e.id) FILTER (WHERE e.id IS NOT NULL), '{}') AS episodes,
        COALESCE(array_agg(DISTINCT e.show_slug) FILTER (WHERE e.id IS NOT NULL), '{}') AS shows
      FROM mst_entities me
      LEFT JOIN mst_episode_entities mee ON mee.entity_slug = me.slug
      LEFT JOIN episodes e ON e.id = mee.episode_id
      WHERE me.entity_type = 'person'
      GROUP BY me.slug, me.name, me.kind, me.role
    `,
    pg<Omit<PersonSource, "slug" | "kind">[]>`
      SELECT g.name,
        (array_agg(g.role) FILTER (WHERE g.role IS NOT NULL AND g.role <> ''))[1] AS role,
        array_agg(e.id) AS episodes,
        array_agg(DISTINCT e.show_slug) AS shows
      FROM episode_guests g
      JOIN episodes e ON e.id = g.episode_id
      GROUP BY g.name
    `,
  ]);
  return mergePeople(entities, guests);
}

export type PersonAppearance = {
  episode_id: string;
  title: string;
  show_slug: string;
  show_name: string | null;
  season: number | null;
  air_year: number | null;
  photo_url: string | null;
  context: string | null;
  source: string;
};

// ─── Featured "On this day" tile for the /episodes archive ──────────────────
//
// Returns a random episode that aired on today's date (any year) — preferring
// ones with a real photograph. Falls back to "this week in <year>" if no
// exact-day match exists. Used by /episodes to replace the boring first tile.

export type FeaturedTile = {
  id: string;
  title: string;
  show_slug: string;
  show_name: string | null;
  air_year: number | null;
  air_date: string | null;
  photo_url: string | null;
  /** "on-this-day" | "this-week" — drives the eyebrow text */
  bucket: "on-this-day" | "this-week";
  /** how many days off from today (0 for on-this-day, 1-7 for this-week) */
  days_off: number;
};

export async function fetchFeaturedTile(month: number, day: number): Promise<FeaturedTile | null> {
  // Defensive: if month=2 day=29 in a non-leap calendar year, clamp to day=28 for
  // the day-of-year computation. The exact-day query below is unaffected — it
  // filters on (month, day) directly and naturally returns empty in non-leap years.
  // Only the make_date in the ±3-day fallback needs guarding.
  const currentYear = new Date().getUTCFullYear();
  const isLeap = (currentYear % 4 === 0 && currentYear % 100 !== 0) || (currentYear % 400 === 0);
  const safeDay = (month === 2 && day === 29 && !isLeap) ? 28 : day;

  // Try exact-day matches first — preferring those with photos.
  const exact = await pg<Array<{
    id: string; title: string; show_slug: string; show_name: string | null;
    air_year: number | null; air_date: string | null; photo_url: string | null;
  }>>`
    SELECT id, title, show_slug, show_name, air_year, air_date::text AS air_date, photo_url
    FROM episodes
    WHERE air_precision = 'day' AND NOT is_placeholder
      AND EXTRACT(MONTH FROM air_date)::int = ${month}
      AND EXTRACT(DAY   FROM air_date)::int = ${day}
    ORDER BY (photo_url IS NOT NULL) DESC, random()
    LIMIT 24
  `;
  if (exact.length > 0) {
    // Prefer the photo-having ones; if none have photos, take any.
    const withPhoto = exact.filter((e) => e.photo_url);
    const pool = withPhoto.length > 0 ? withPhoto : exact;
    const pick = pool[Math.floor(Math.random() * pool.length)]!;
    return { ...pick, bucket: "on-this-day", days_off: 0 };
  }

  // Fallback: episodes within ±3 days. Same photo-preference.
  const week = await pg<Array<{
    id: string; title: string; show_slug: string; show_name: string | null;
    air_year: number | null; air_date: string | null; photo_url: string | null;
    days_off: number;
  }>>`
    WITH today_doy AS (
      SELECT EXTRACT(DOY FROM make_date(EXTRACT(YEAR FROM CURRENT_DATE)::int, ${month}, ${safeDay}))::int AS doy
    )
    SELECT id, title, show_slug, show_name, air_year, air_date::text AS air_date, photo_url,
           LEAST(
             abs(EXTRACT(DOY FROM air_date)::int - (SELECT doy FROM today_doy)),
             365 - abs(EXTRACT(DOY FROM air_date)::int - (SELECT doy FROM today_doy))
           )::int AS days_off
    FROM episodes
    WHERE air_precision = 'day' AND NOT is_placeholder
      AND LEAST(
            abs(EXTRACT(DOY FROM air_date)::int - (SELECT doy FROM today_doy)),
            365 - abs(EXTRACT(DOY FROM air_date)::int - (SELECT doy FROM today_doy))
          ) <= 3
    ORDER BY (photo_url IS NOT NULL) DESC, days_off ASC, random()
    LIMIT 24
  `;
  if (week.length > 0) {
    const withPhoto = week.filter((e) => e.photo_url);
    const pool = withPhoto.length > 0 ? withPhoto : week;
    const pick = pool[Math.floor(Math.random() * pool.length)]!;
    return { ...pick, bucket: "this-week", days_off: pick.days_off };
  }

  return null;
}

// ─── On this day in Martha history ──────────────────────────────────────────
export type OnThisDayRow = {
  id: string;
  title: string;
  show_slug: string;
  show_name: string | null;
  air_year: number | null;
  air_date: string | null;
  photo_url: string | null;
};

export async function fetchOnThisDay(month: number, day: number): Promise<OnThisDayRow[]> {
  return pg<OnThisDayRow[]>`
    SELECT id, title, show_slug, show_name, air_year, air_date::text AS air_date, photo_url
    FROM episodes
    WHERE air_precision = 'day' AND NOT is_placeholder
      AND EXTRACT(MONTH FROM air_date)::int = ${month}
      AND EXTRACT(DAY   FROM air_date)::int = ${day}
    ORDER BY air_year ASC NULLS LAST, title ASC
  `;
}

// ─── Entity connections (used by /people/:slug and /places/:slug) ───────────
//
// "Often appeared with X" — entities that share ≥ 2 episodes with the subject,
// drawn from mst_episode_entities. Cross-type intentionally (a person's page
// may surface a closely-linked place and vice-versa).

export type Connection = {
  slug: string;
  name: string;
  kind: string;
  entity_type: string;
  role: string | null;
  shared: number;
};

export async function fetchConnections(slug: string, limit = 10): Promise<Connection[]> {
  // PERSON_ALIASES collapses dual identities for people (Martha Kostyra vs Mrs. Kostyra);
  // for place slugs it's a no-op pass-through, so this single call covers both entity types.
  const canonical = canonicalSlug(slug);
  const rows = await pg<Connection[]>`
    SELECT other.slug, other.name, other.kind, other.entity_type, other.role,
           count(*)::int AS shared
    FROM mst_episode_entities me1
    JOIN mst_episode_entities me2
      ON me1.episode_id = me2.episode_id
     AND me1.entity_slug <> me2.entity_slug
    JOIN mst_entities other ON other.slug = me2.entity_slug
    WHERE me1.entity_slug = ${canonical}
      AND other.mentions > 0
    GROUP BY other.slug, other.name, other.kind, other.entity_type, other.role
    HAVING count(*) >= 2
    ORDER BY shared DESC, other.mentions DESC, other.name ASC
    LIMIT ${limit}
  `;
  return rows;
}

export async function fetchPersonDetail(slug: string): Promise<{ person: UnifiedPerson | null; appearances: PersonAppearance[] }> {
  const canonical = canonicalSlug(slug);
  const person = (await fetchUnifiedPeople()).find((p) => p.slug === canonical) ?? null;
  if (!person) return { person: null, appearances: [] };

  // Guests are filed by name, so find every spelling that slugifies to this person.
  const guestNames = (await pg<Array<{ name: string }>>`SELECT DISTINCT name FROM episode_guests`)
    .map((r) => r.name)
    .filter((name) => canonicalSlug(slugify(name)) === canonical);

  const [mstApps, guestApps] = await Promise.all([
    pg<PersonAppearance[]>`
      SELECT e.id AS episode_id, e.title, e.show_slug, e.show_name,
        e.season, e.air_year, e.photo_url, mee.context, 'mst_entity' AS source
      FROM mst_episode_entities mee
      JOIN episodes e ON e.id = mee.episode_id
      WHERE mee.entity_slug = ANY(${slugsFor(canonical)})
    `,
    pg<PersonAppearance[]>`
      SELECT e.id AS episode_id, e.title, e.show_slug, e.show_name,
        e.season, e.air_year, e.photo_url, g.role AS context, 'episode_guest' AS source
      FROM episode_guests g
      JOIN episodes e ON e.id = g.episode_id
      WHERE g.name = ANY(${guestNames})
    `,
  ]);

  const byEpisode = new Map<string, PersonAppearance>();
  for (const a of [...mstApps, ...guestApps]) if (!byEpisode.has(a.episode_id)) byEpisode.set(a.episode_id, a);
  const appearances = [...byEpisode.values()].sort((a, b) => (b.air_year ?? 0) - (a.air_year ?? 0) || a.title.localeCompare(b.title));
  return { person, appearances };
}
