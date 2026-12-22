// Queries for the home page and the archive list.
import { LRUCache } from "lru-cache";
import { sql } from "../client.js";
import type { EpisodeRow } from "../queries.js";
import { GRADES } from "../../lib/honesty.js";
import { likeContains } from "../../lib/params.js";
import { MAY_SHOW_RUNDOWN_SQL, mayShowRundown, rundownSegments } from "../../lib/rundown.js";
import { fetchBrowse, plainTitle, realSynopsis, type Topic } from "./browse.js";
import { DERIVED_PLACES, nameSlug } from "./directory-text.js";
import { fetchDirectory, type Entry } from "./people.js";
import { subjectSlug } from "./subjects.js";
import { FOLD, fold, matchesAll, sentence, snippet, words, wordPattern, type ArchiveQuery } from "./archive-params.js";

export type ArchiveRow = EpisodeRow & { rundown: string | null };
export type Facet = { value: string; label: string; count: number };
export type ArchiveFacets = { shows: Facet[]; seasons: Facet[]; years: Facet[]; topics: Facet[]; grades: Facet[] };

const folded = (value: any) => sql`translate(lower(${value}), ${FOLD.from}, ${FOLD.to})`;
const and = (parts: any[]) => parts.reduce((a, b) => sql`${a} AND ${b}`);
// Linked through a person, not named by the episode's own record.
const namedPlace = sql`m.slug <> ALL(${Object.keys(DERIVED_PLACES)}::text[])`;
const rundown = sql`(SELECT max(i.description) FROM mst_collection_items i WHERE i.vhx_id = e.mst_vhx_id)`;
const lower = (list: string[]) => list.map((s) => s.toLowerCase());

// ─── Search ───

const searches = new LRUCache<string, string[]>({ max: 60, ttl: 1000 * 60 * 5 });

/**
 * Ids of the titled episodes in which every word of the search is found, best first: words in the
 * title, then in guests, places, dishes and listed segments, then in tags, then in the synopsis.
 * Entries that stand for an untitled broadcast hold nothing to search.
 */
export async function searchIds(q: string): Promise<string[]> {
  const ws = words(q);
  if (!ws.length) return [];
  const key = ws.join(" ");
  const cached = searches.get(key);
  if (cached) return cached;

  const strict = ws.map((w) => wordPattern(w));
  const loose = ws.map((w) => wordPattern(w, true));
  const phrase = strict.join("[a-z']*[^a-z0-9]+");
  const every = (test: (i: number) => any) => sql`(${and(ws.map((_, i) => test(i)))})`;
  const inTitle = (i: number) => sql`t ~ ${loose[i]!}`;
  const inCredits = (i: number) => sql`(t ~ ${loose[i]!} OR c ~ ${loose[i]!})`;
  const inTags = (i: number) => sql`(t ~ ${loose[i]!} OR c ~ ${loose[i]!} OR k ~ ${strict[i]!} OR y = ${ws[i]!})`;
  const anywhere = (i: number) => sql`(t ~ ${loose[i]!} OR c ~ ${loose[i]!} OR k ~ ${strict[i]!} OR y = ${ws[i]!} OR d ~ ${strict[i]!})`;

  const rows = await sql<{ id: string }[]>`
    WITH text AS MATERIALIZED (
      SELECT e.id, e.air_year, e.air_date, e.air_year::text AS y,
        ${folded(sql`e.title`)} AS t,
        ${folded(sql`concat_ws(' ; ',
          (SELECT string_agg(g.name, ' ; ') FROM episode_guests g WHERE g.episode_id = e.id),
          (SELECT string_agg(r.name, ' ; ') FROM episode_recipes r WHERE r.episode_id = e.id),
          (SELECT string_agg(m.name, ' ; ') FROM mst_episode_entities x JOIN mst_entities m ON m.slug = x.entity_slug WHERE x.episode_id = e.id AND ${namedPlace}),
          CASE WHEN ${sql.unsafe(MAY_SHOW_RUNDOWN_SQL)} THEN ${rundown} END)`)} AS c,
        ${folded(sql`coalesce((SELECT string_agg(k.tag, ' ; ') FROM episode_tags k WHERE k.episode_id = e.id), '')`)} AS k,
        CASE WHEN e.synopsis_generated OR e.description ~ 'inside look at its food culture' THEN '' ELSE ${folded(sql`coalesce(e.description, '')`)} END AS d
      FROM episodes e WHERE NOT e.is_placeholder
    )
    SELECT id FROM text
    WHERE ${every(anywhere)}
    ORDER BY
      CASE WHEN t ~ ${phrase} THEN 0 WHEN ${every((i) => sql`t ~ ${strict[i]!}`)} THEN 1 WHEN ${every(inTitle)} THEN 2
           WHEN c ~ ${phrase} THEN 3 WHEN ${every(inCredits)} THEN 4 WHEN ${every(inTags)} THEN 5
           WHEN d ~ ${phrase} THEN 6 ELSE 7 END,
      air_year DESC NULLS LAST, air_date DESC NULLS LAST, id`;
  const ids = rows.map((r) => r.id);
  searches.set(key, ids);
  return ids;
}

// ─── The list ───

type Omit = "show" | "season" | "year" | "confidence";

/** A topic by its address, or by a word for it: "baking", "pie", "Italian". */
async function topicOf(value: string): Promise<Topic | null> {
  const b = await fetchBrowse();
  const slug = subjectSlug(value);
  return b.bySlug.get(slug) ?? b.bySlug.get(b.aliases.get(slug) ?? "") ?? null;
}

/** Episode ids for a topic, or for a rarer word that has no topic of its own. */
async function topicIds(value: string): Promise<string[]> {
  const topic = await topicOf(value);
  if (topic) return topic.episodes.map((e) => e.id);
  const word = value.toLowerCase();
  const rows = await sql<{ id: string }[]>`
    SELECT episode_id AS id FROM episode_topics WHERE lower(topic) = ${word}
    UNION SELECT episode_id FROM episode_themes WHERE lower(theme) = ${word}
    UNION SELECT episode_id FROM episode_tags WHERE lower(tag) = ${word}`;
  return rows.map((r) => r.id);
}

/** The query with each topic under its own address, and the names those addresses stand for. */
export async function resolveTopics(p: ArchiveQuery): Promise<{ query: ArchiveQuery; topicName: (slug: string) => string }> {
  const found = await Promise.all(p.topic.map(topicOf));
  const labels = new Map(found.flatMap((t) => (t ? [[t.slug, t.label] as const] : [])));
  return {
    query: { ...p, topic: [...new Set(p.topic.map((t, i) => found[i]?.slug ?? t))] },
    topicName: (slug) => labels.get(slug) ?? sentence(slug),
  };
}

/** Which episodes a search and the chosen topics leave. */
type Found = { ids: string[] | null; topics: string[][] };

/** FROM and WHERE for a query. Facets leave out their own filter so the other choices stay visible. */
function scope(p: ArchiveQuery, { ids, topics }: Found, omit?: Omit) {
  const parts: any[] = [sql`TRUE`];
  if (p.show.length && omit !== "show") parts.push(sql`e.show_slug = ANY(${p.show}::text[])`);
  if (p.season !== undefined && omit !== "season" && omit !== "show") parts.push(sql`e.season = ${p.season}`);
  if (p.year !== undefined && omit !== "year") parts.push(sql`e.air_year = ${p.year}`);
  if (p.confidence && omit !== "confidence") parts.push(sql`e.grade = ${p.confidence}`);
  if (p.guest) {
    const name = likeContains(p.guest);
    parts.push(sql`(EXISTS (SELECT 1 FROM episode_guests g WHERE g.episode_id = e.id AND g.name ILIKE ${name})
      OR EXISTS (SELECT 1 FROM mst_episode_entities x JOIN mst_entities m ON m.slug = x.entity_slug WHERE x.episode_id = e.id AND m.entity_type = 'person' AND m.name ILIKE ${name}))`);
  }
  for (const t of topics) parts.push(sql`e.id = ANY(${t}::text[])`);
  if (p.theme.length) parts.push(sql`(SELECT count(DISTINCT lower(theme)) FROM episode_themes s WHERE s.episode_id = e.id AND lower(s.theme) = ANY(${lower(p.theme)}::text[])) = ${p.theme.length}`);
  if (p.tag.length) parts.push(sql`(SELECT count(DISTINCT lower(tag)) FROM episode_tags s WHERE s.episode_id = e.id AND lower(s.tag) = ANY(${lower(p.tag)}::text[])) = ${p.tag.length}`);
  const from = ids ? sql`FROM episodes e JOIN unnest(${ids}::text[]) WITH ORDINALITY AS hit(id, place) ON hit.id = e.id` : sql`FROM episodes e`;
  return sql`${from} LEFT JOIN shows s ON s.slug = e.show_slug WHERE ${and(parts)}`;
}

/** Untitled broadcasts come last in every order. Within a year, dates come before year-only ones. */
function order(p: ArchiveQuery) {
  const number = sql`e.season DESC NULLS LAST, e.episode_number DESC NULLS LAST, e.id`;
  switch (p.sort) {
    case "best":
      return sql`hit.place`;
    case "date-asc":
      return sql`e.is_placeholder, e.air_year NULLS LAST, (e.air_precision IN ('day', 'month')) DESC NULLS LAST, e.air_date NULLS LAST, e.season NULLS LAST, e.episode_number NULLS LAST, e.id`;
    case "title":
      return sql`e.is_placeholder, ${folded(sql`e.title`)}, e.id`;
    case "show":
      return sql`e.is_placeholder, s.sort_order NULLS LAST, e.season NULLS LAST, e.episode_number NULLS LAST, e.air_date, e.id`;
    default:
      return sql`e.is_placeholder, e.air_year DESC NULLS LAST, (e.air_precision IN ('day', 'month')) DESC NULLS LAST, e.air_date DESC NULLS LAST, ${number}`;
  }
}

export type ArchiveCount = { total: number; untitled: number; found: Found };

export async function fetchArchiveCount(p: ArchiveQuery): Promise<ArchiveCount> {
  const [ids, topics] = await Promise.all([p.q ? searchIds(p.q) : null, Promise.all(p.topic.map(topicIds))]);
  const found = { ids, topics };
  const [row] = await sql<{ total: number; untitled: number }[]>`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE e.is_placeholder)::int AS untitled ${scope(p, found)}`;
  return { total: row?.total ?? 0, untitled: row?.untitled ?? 0, found };
}

export async function fetchArchiveRows(p: ArchiveQuery, found: Found): Promise<ArchiveRow[]> {
  const rows = await sql<ArchiveRow[]>`
    SELECT e.*, s.name AS show_name, e.air_date::text AS air_date, ${rundown} AS rundown ${scope(p, found)}
    ORDER BY ${order(p)} LIMIT ${p.pageSize} OFFSET ${(p.page - 1) * p.pageSize}`;
  return rows.map((r) => ({ ...r, title: plainTitle(r.title) }));
}

export async function fetchArchiveFacets(p: ArchiveQuery, found: Found): Promise<ArchiveFacets> {
  type Row = { value: string; label: string; count: number };
  const [browse, shows, seasons, years, inScope, grades] = await Promise.all([
    fetchBrowse(),
    sql<Row[]>`SELECT e.show_slug AS value, coalesce(min(s.name), e.show_slug) AS label, count(*)::int AS count ${scope(p, found, "show")} GROUP BY e.show_slug, s.sort_order ORDER BY count DESC, label`,
    p.show.length === 1
      ? sql<Row[]>`SELECT e.season::text AS value, e.season::text AS label, count(*)::int AS count ${scope(p, found, "season")} AND e.season IS NOT NULL GROUP BY e.season ORDER BY e.season`
      : Promise.resolve([] as Row[]),
    sql<Row[]>`SELECT e.air_year::text AS value, e.air_year::text AS label, count(*)::int AS count ${scope(p, found, "year")} AND e.air_year IS NOT NULL GROUP BY e.air_year ORDER BY e.air_year DESC`,
    sql<{ id: string }[]>`SELECT e.id ${scope(p, found)}`,
    sql<Row[]>`SELECT e.grade AS value, e.grade AS label, count(*)::int AS count ${scope(p, found, "confidence")} AND e.grade IS NOT NULL GROUP BY e.grade`,
  ]);
  const here = new Set(inScope.map((r) => r.id));
  const topics = browse.topics
    .map((t) => ({ value: t.slug, label: t.label, count: t.episodes.filter((e) => here.has(e.id)).length }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return { shows, seasons, years, topics, grades: GRADES.flatMap((g) => grades.filter((r) => r.value === g)) };
}

/** One line per episode id: why a search found it, or who and what is in it. */
export async function fetchRowNotes(rows: ArchiveRow[], q: string | undefined): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!rows.length) return out;
  const ids = rows.map((r) => r.id);
  const [directory, credits] = await Promise.all([
    fetchDirectory(),
    sql<{ id: string; kind: "person" | "place" | "recipe"; name: string }[]>`
      SELECT episode_id AS id, 'person' AS kind, name, position FROM episode_guests WHERE episode_id = ANY(${ids}::text[])
      UNION ALL
      SELECT x.episode_id, m.entity_type, m.name, 100 + x.id
        FROM mst_episode_entities x JOIN mst_entities m ON m.slug = x.entity_slug WHERE x.episode_id = ANY(${ids}::text[]) AND ${namedPlace}
      UNION ALL
      SELECT episode_id, 'recipe', name, 1000 + position FROM episode_recipes WHERE episode_id = ANY(${ids}::text[])
      ORDER BY position`,
  ]);
  const ws = q ? words(q) : [];
  for (const r of rows) {
    if (r.is_placeholder) continue;
    // One person can be filed under two names; the directory knows which is kept.
    const seen = new Map<string, { kind: string; raw: string; name: string; tentative: boolean }>();
    for (const c of credits) {
      if (c.id !== r.id) continue;
      const entry = c.kind === "person" ? directory.person(nameSlug(c.name)) : c.kind === "place" ? directory.place(nameSlug(c.name)) : null;
      const key = `${c.kind} ${entry?.slug ?? fold(c.name)}`;
      if (!seen.has(key)) seen.set(key, { kind: c.kind, raw: c.name, name: entry?.name ?? c.name, tentative: entry?.tentative ?? false });
    }
    const mine = [...seen.values()];
    const segments = mayShowRundown(r.mst_match_score) ? rundownSegments(r.rundown).map((x) => x.title) : [];
    if (ws.length && !matchesAll(r.title, ws)) {
      const hit = mine.find((c) => matchesAll(`${c.raw} ${c.name}`, ws)) ?? mine.find((c) => ws.some((w) => matchesAll(`${c.raw} ${c.name}`, [w])));
      const segment = segments.find((x) => matchesAll(x, ws));
      const synopsis = realSynopsis(r.description);
      const passage = synopsis ? snippet(synopsis, ws) : null;
      if (hit) {
        const lead = hit.kind === "recipe" ? "Listed:" : hit.kind === "place" ? "At" : "With";
        out.set(r.id, `${hit.tentative ? `Possibly ${lead.toLowerCase()}` : lead} ${hit.name}`);
      } else if (segment) out.set(r.id, `Listed: ${segment}`);
      else if (passage) out.set(r.id, passage);
      if (out.has(r.id)) continue;
    }
    const title = fold(r.title);
    const names = (kind: string) => mine.filter((c) => c.kind === kind && !c.tentative && !title.includes(fold(c.name))).map((c) => c.name).slice(0, 3);
    const guests = names("person");
    const recipes = names("recipe");
    if (guests.length) out.set(r.id, `With ${guests.join(", ")}`);
    else if (recipes.length) out.set(r.id, `Listed: ${recipes.join(", ")}`);
    else if (/^Season \d+, episode /.test(r.title) && segments.length) out.set(r.id, `Listed: ${segments.slice(0, 3).join(", ")}`);
  }
  return out;
}

export type Related = { kind: "topic" | "person" | "place"; name: string; href: string };

const byEpisodes = (a: Entry, b: Entry) => b.episodes.length - a.episodes.length;

/** Topics, people and places whose own name holds every word of the search. */
export async function fetchRelated(q: string): Promise<Related[]> {
  const ws = words(q);
  const [browse, directory] = await Promise.all([fetchBrowse(), fetchDirectory()]);
  const named = (list: Entry[]) => list.filter((x) => matchesAll(x.name, ws)).sort(byEpisodes).slice(0, 3);
  return [
    ...browse.topics.filter((t) => matchesAll(t.label, ws)).slice(0, 2).map((t) => ({ kind: "topic" as const, name: t.label, href: `/topics/${t.slug}` })),
    ...named(directory.people).map((x) => ({ kind: "person" as const, name: x.name, href: `/people/${x.slug}` })),
    ...named(directory.places.filter((x) => x.group !== "segments")).map((x) => ({ kind: "place" as const, name: x.name, href: `/places/${x.slug}` })),
  ];
}

// ─── Home ───

export type HomeCounts = { titled: number; shows: number; first: number; last: number };

export async function fetchHomeCounts(): Promise<HomeCounts> {
  const [row] = await sql<HomeCounts[]>`
    SELECT (SELECT count(*)::int FROM shows) AS shows,
           count(*)::int AS titled, min(air_year) AS first, max(air_year) AS last
    FROM episodes WHERE NOT is_placeholder`;
  return row!;
}

export type HomeEpisode = {
  id: string;
  title: string;
  show_slug: string;
  show_name: string | null;
  air_date: string | null;
  air_year: number | null;
  air_precision: string | null;
  grade: string | null;
  photo_url: string | null;
};

const HOME_COLUMNS = sql`e.id, e.title, e.show_slug, s.name AS show_name, e.air_date::text AS air_date, e.air_year, e.air_precision, e.grade, e.photo_url`;

// Program numbers such as "MSL Season 9 Episode 165V" and "Season 8, program 164" say nothing on a front page.
const NAMED = sql`e.title !~* '^(MSL Season \\d+|Season \\d+, program \\d+)'`;

// Stills looked at one by one: they fit the title, nobody's head is cut off, and no caption runs across them.
// All are from seasons 1 to 4, which were matched to their recordings by broadcast code.
const REVIEWED = [
  "s01e04 s01e12 s01e14 s01e16 s01e17 s01e25 s01e28",
  "s02e01 s02e04 s02e06 s02e09 s02e12 s02e17 s02e22 s02e23 s02e26 s02e29 s02e30",
  "s03e07 s03e10 s03e12 s03e13 s03e14 s03e16 s03e19 s03e21 s03e24 s03e29",
  "s04e01 s04e04 s04e10 s04e11 s04e13 s04e14 s04e15 s04e18 s04e19 s04e20 s04e23 s04e24 s04e29 s04e30",
].flatMap((season) => season.split(" ").map((code) => `martha-stewart-living-${code}`));

/** The reviewed episode that aired closest to this day of the year, so the picture suits the season. */
export async function fetchOpeningEpisode(month: number, day: number, year: number): Promise<HomeEpisode | null> {
  const [row] = await sql<HomeEpisode[]>`
    WITH near AS (
      SELECT e.id, abs(EXTRACT(DOY FROM make_date(2000, EXTRACT(MONTH FROM e.air_date)::int, EXTRACT(DAY FROM e.air_date)::int))
        - EXTRACT(DOY FROM make_date(2000, ${month}::int, ${day}::int))) AS days
      FROM episodes e WHERE e.id = ANY(${REVIEWED}::text[]) AND e.photo_url IS NOT NULL AND e.air_precision = 'day'
    )
    SELECT ${HOME_COLUMNS} FROM near JOIN episodes e ON e.id = near.id LEFT JOIN shows s ON s.slug = e.show_slug
    ORDER BY least(near.days, 366 - near.days), md5(e.id || ${String(year)}::text) LIMIT 1`;
  return row ?? null;
}

/** Titled episodes known to have aired on this month and day, oldest first. */
export async function fetchOnThisDate(month: number, day: number): Promise<HomeEpisode[]> {
  return sql<HomeEpisode[]>`
    SELECT ${HOME_COLUMNS} FROM episodes e LEFT JOIN shows s ON s.slug = e.show_slug
    WHERE e.air_precision = 'day' AND NOT e.is_placeholder AND ${NAMED}
      AND EXTRACT(MONTH FROM e.air_date) = ${month} AND EXTRACT(DAY FROM e.air_date) = ${day}
    ORDER BY e.air_date, e.id`;
}

export async function fetchHomeEpisode(id: string): Promise<HomeEpisode | null> {
  const [row] = await sql<HomeEpisode[]>`
    SELECT ${HOME_COLUMNS} FROM episodes e LEFT JOIN shows s ON s.slug = e.show_slug WHERE e.id = ${id} AND e.photo_url IS NOT NULL`;
  return row ?? null;
}

/** The topics with the most titled episodes, and the ones the front page names outright. */
export async function fetchHomeTopics(limit: number, chosen: string[]): Promise<{ top: Topic[]; chosen: Topic[] }> {
  const { topics, bySlug } = await fetchBrowse();
  return {
    top: [...topics].sort((a, b) => b.episodes.length - a.episodes.length || a.label.localeCompare(b.label)).slice(0, limit),
    chosen: chosen.flatMap((slug) => bySlug.get(slug) ?? []),
  };
}

export type HomeName = { slug: string; name: string; count: string };

const episodeCount = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "episode" : "episodes"}`;

/** Co-hosts, then the people in the most episodes. */
export async function fetchTopPeople(limit: number): Promise<HomeName[]> {
  const { people } = await fetchDirectory();
  return people
    .filter((x) => !x.tentative && (x.coHost || x.episodes.length))
    .sort((a, b) => Number(!!b.coHost) - Number(!!a.coHost) || byEpisodes(a, b))
    .slice(0, limit)
    .map((x) => ({ slug: x.slug, name: x.name, count: x.coHost ? "Co-host" : episodeCount(x.episodes.length) }));
}

export async function fetchTopPlaces(limit: number): Promise<HomeName[]> {
  const { places } = await fetchDirectory();
  return places
    .filter((x) => !x.tentative && !x.derivedFrom && x.episodes.length && x.group !== "segments")
    .sort(byEpisodes)
    .slice(0, limit)
    .map((x) => ({ slug: x.slug, name: x.name, count: episodeCount(x.episodes.length) }));
}
