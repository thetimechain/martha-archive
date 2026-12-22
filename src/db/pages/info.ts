// Everything /facts and /gaps state, counted when the page is asked for.
import { sql } from "../client.js";
import { toCard, type EpisodeCardData } from "../../views/components/EpisodeCard.js";
import { fetchBrowse, plainTitle, type Browse, type Topic } from "./browse.js";
import { fetchDirectory, type Person } from "./people.js";
import type { Grade } from "../../lib/honesty.js";

type Dated = EpisodeCardData | null;
export type Count = { key: string; n: number };

export type Facts = {
  titled: number;
  untitled: number;
  shows: { slug: string; name: string; first: number; last: number; titled: number }[];
  years: { year: number; n: number }[];
  first: Dated;
  last: Dated;
  months: Count[];
  weekdays: Count[];
  /** Busiest day of the year as MM-DD. */
  /** The day of the year with the most episodes, and any that tie with it. */
  days: Count[];
  releases: { iso: string; n: number; show: string } | null;
  mostGuests: { episode: EpisodeCardData; n: number } | null;
  mostRecipes: { episode: EpisodeCardData; n: number } | null;
  recipes: { names: string[]; n: number };
  people: Person[];
  topics: Topic[];
  trends: { topic: Topic; periods: { label: string; share: number; n: number; of: number }[] }[];
};

const PERIODS: [number, number][] = [
  [1986, 1996],
  [1997, 2000],
  [2001, 2004],
  [2005, 2012],
  [2013, 2019],
  [2020, 2024],
];

const card = (r: any): EpisodeCardData => toCard({ ...r, title: plainTitle(r.title) });
const COLUMNS = sql`e.id, e.title, e.show_slug, e.show_name, e.air_date::text AS air_date, e.air_year, e.air_precision, e.photo_url, e.grade`;
// A date counts in the records below only when a listing gives it.
const KNOWN_DAY = sql`NOT e.is_placeholder AND e.air_precision = 'day' AND e.grade IS DISTINCT FROM 'inferred'`;

export async function fetchFacts(): Promise<Facts> {
  const [totals, shows, years, first, last, months, weekdays, day, releases, guests, recipes, repeated, directory, browse] = await Promise.all([
    sql<{ titled: number; untitled: number }[]>`
      SELECT COUNT(*) FILTER (WHERE NOT is_placeholder)::int AS titled, COUNT(*) FILTER (WHERE is_placeholder)::int AS untitled FROM episodes`,
    sql<Facts["shows"]>`
      SELECT s.slug, s.name, MIN(e.air_year)::int AS first, MAX(e.air_year)::int AS last, COUNT(*) FILTER (WHERE NOT e.is_placeholder)::int AS titled
      FROM shows s JOIN episodes e ON e.show_slug = s.slug WHERE e.air_year IS NOT NULL
      GROUP BY s.slug, s.name ORDER BY MIN(e.air_year), MIN(e.air_date)`,
    sql<Facts["years"]>`
      SELECT air_year AS year, COUNT(*)::int AS n FROM episodes WHERE NOT is_placeholder AND air_year IS NOT NULL GROUP BY 1 ORDER BY 1`,
    sql`SELECT ${COLUMNS} FROM episodes e WHERE ${KNOWN_DAY} ORDER BY e.air_date, e.id LIMIT 1`,
    sql`SELECT ${COLUMNS} FROM episodes e WHERE ${KNOWN_DAY} ORDER BY e.air_date DESC, e.episode_number DESC NULLS LAST, e.id DESC LIMIT 1`,
    sql<Count[]>`SELECT to_char(e.air_date, 'FMMonth') AS key, COUNT(*)::int AS n FROM episodes e WHERE ${KNOWN_DAY} GROUP BY 1, EXTRACT(MONTH FROM e.air_date) ORDER BY EXTRACT(MONTH FROM e.air_date)`,
    sql<Count[]>`SELECT to_char(e.air_date, 'FMDay') AS key, COUNT(*)::int AS n FROM episodes e WHERE ${KNOWN_DAY} GROUP BY 1 ORDER BY 2 DESC`,
    sql<Count[]>`SELECT to_char(e.air_date, 'MM-DD') AS key, COUNT(*)::int AS n FROM episodes e WHERE ${KNOWN_DAY} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 12`,
    sql<{ iso: string; n: number; show: string }[]>`
      SELECT e.air_date::text AS iso, COUNT(*)::int AS n, MIN(e.show_name) AS show FROM episodes e WHERE ${KNOWN_DAY} GROUP BY e.air_date ORDER BY 2 DESC, 1 LIMIT 1`,
    sql`SELECT ${COLUMNS}, g.n FROM episodes e JOIN (SELECT episode_id, COUNT(DISTINCT name)::int AS n FROM episode_guests GROUP BY 1) g ON g.episode_id = e.id ORDER BY g.n DESC, e.id LIMIT 2`,
    sql`SELECT ${COLUMNS}, r.n FROM episodes e JOIN (SELECT episode_id, COUNT(DISTINCT name)::int AS n FROM episode_recipes GROUP BY 1) r ON r.episode_id = e.id ORDER BY r.n DESC, e.id LIMIT 2`,
    sql<Count[]>`SELECT MIN(name) AS key, COUNT(DISTINCT episode_id)::int AS n FROM episode_recipes GROUP BY lower(name) ORDER BY 2 DESC, 1 LIMIT 40`,
    fetchDirectory(),
    fetchBrowse(),
  ]);

  const topics = [...browse.topics].sort((a, b) => b.episodes.length - a.episodes.length);
  return {
    titled: totals[0]!.titled,
    untitled: totals[0]!.untitled,
    shows: [...shows],
    years: [...years],
    first: first[0] ? card(first[0]) : null,
    last: last[0] ? card(last[0]) : null,
    months: [...months],
    weekdays: [...weekdays],
    days: day.filter((d) => d.n === day[0]!.n),
    releases: releases[0] ?? null,
    mostGuests: guests[0] && guests[0].n !== guests[1]?.n ? { episode: card(guests[0]), n: guests[0].n } : null,
    mostRecipes: recipes[0] && recipes[0].n !== recipes[1]?.n ? { episode: card(recipes[0]), n: recipes[0].n } : null,
    recipes: { names: repeated.filter((r) => r.n === repeated[0]!.n).map((r) => r.key), n: repeated[0]?.n ?? 0 },
    people: mostCredited(directory.people),
    topics: topics.slice(0, 12),
    trends: trends(browse, topics),
  };
}

/** Up to ten people. A tie that would be cut in the middle is left out whole. */
function mostCredited(people: Person[]): Person[] {
  const sorted = people.filter((p) => !p.tentative && p.episodes.length > 0).sort((a, b) => b.episodes.length - a.episodes.length);
  const cut = sorted[10]?.episodes.length ?? 0;
  return sorted.slice(0, 10).filter((p) => p.episodes.length > cut);
}

/** The largest topic of each group, as a share of the episodes with any known subject in each period. */
function trends(browse: Browse, bySize: Topic[]): Facts["trends"] {
  const known = new Set(browse.topics.flatMap((t) => t.episodes.map((e) => e.id)));
  const within = (year: number | null, [from, to]: [number, number]) => year !== null && year >= from && year <= to;
  const totals = PERIODS.map((p) => browse.episodes.filter((e) => known.has(e.id) && within(e.year, p)).length);
  const all = bySize.map((topic) => ({
    topic,
    periods: PERIODS.map((p, i) => {
      const n = topic.episodes.filter((e) => within(e.year, p)).length;
      return { label: `${p[0]} to ${p[1]}`, n, of: totals[i]!, share: totals[i] ? n / totals[i]! : 0 };
    }),
  }));
  // A tag on every episode of a period ("home", before 1997) was a default of the listing, not a subject.
  const telling = all.filter((t) => t.periods.every((p) => p.share < 0.95));
  return telling.filter((t, i) => telling.findIndex((x) => x.topic.group === t.topic.group) === i).slice(0, 6);
}

export type Coverage = {
  slug: string;
  name: string;
  /** Broadcasts the show is known to have had, when that is more than the archive holds. */
  known: number | null;
  titled: number;
  untitled: number;
  /** Known, with only the month or the year on record. */
  noDay: number;
  /** Known, with a date worked out from the program code. */
  inferredDates: number;
  /** Known by a catalog number instead of a title. */
  numbered: number;
  photos: number;
};

export async function fetchCoverage(): Promise<{ shows: Coverage[]; grades: { grade: Grade; titled: number; untitled: number }[]; disputed: number }> {
  const [shows, grades, disputed] = await Promise.all([
    sql<Coverage[]>`
      SELECT s.slug, s.name, s.total_episodes AS known,
        COUNT(*) FILTER (WHERE NOT e.is_placeholder)::int AS titled,
        COUNT(*) FILTER (WHERE e.is_placeholder)::int AS untitled,
        COUNT(*) FILTER (WHERE NOT e.is_placeholder AND e.air_precision IN ('month', 'year'))::int AS "noDay",
        COUNT(*) FILTER (WHERE NOT e.is_placeholder AND e.grade = 'inferred')::int AS "inferredDates",
        COUNT(*) FILTER (WHERE NOT e.is_placeholder AND e.title ~ '^(MSL (Season|Episode) \\d+ Episode|Season \\d+, (program|episode)) ?\\w+$')::int AS numbered,
        COUNT(e.photo_url)::int AS photos
      FROM shows s JOIN episodes e ON e.show_slug = s.slug
      GROUP BY s.slug, s.name, s.total_episodes ORDER BY COUNT(*) DESC`,
    sql<{ grade: Grade; titled: number; untitled: number }[]>`
      SELECT COALESCE(grade, 'partial') AS grade, COUNT(*) FILTER (WHERE NOT is_placeholder)::int AS titled, COUNT(*) FILTER (WHERE is_placeholder)::int AS untitled
      FROM episodes GROUP BY 1`,
    sql<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM episodes WHERE number_disputed`,
  ]);
  return { shows: shows.map((s) => ({ ...s, known: (s.known ?? 0) > s.titled + s.untitled ? s.known : null })), grades: [...grades], disputed: disputed[0]!.n };
}

/** One segment title from the video listings for each code, as it was written there. */
export async function fetchCodeExamples(codes: string[]): Promise<Map<string, { title: string; segments: number }>> {
  const rows = await sql<{ code: string; line: string }[]>`
    SELECT DISTINCT c.code, trim(regexp_replace(l.line, '^[-+•\\s]+', '')) AS line
    FROM unnest(${codes}::text[]) AS c(code)
    JOIN (SELECT DISTINCT regexp_split_to_table(description, '\\r?\\n') AS line FROM mst_collection_items) l
      ON l.line ~ ('\\m' || c.code || '\\M')
    ORDER BY 1, 2`;
  const examples = new Map<string, { title: string; segments: number }>();
  for (const code of codes) {
    const own = rows.filter((r) => r.code === code).map((r) => r.line);
    // A plain one: this code alone, long enough to say something, short enough to read at a glance.
    const plain = own.filter((l) => l.length >= code.length + 8 && l.length <= 34 && !/\b(Pts?|Parts?)\b/.test(l) && !codes.some((c) => c !== code && new RegExp(`\\b${c}\\b`).test(l)));
    const title = plain[0] ?? own[0];
    if (title) examples.set(code, { title, segments: own.length });
  }
  return examples;
}
