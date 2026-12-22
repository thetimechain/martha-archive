// Broadcast days for /calendar and /today: every show, titled episodes and inferred broadcasts apart.
import { sql } from "../client.js";
import { toCard, type EpisodeCardData } from "../../views/components/EpisodeCard.js";

export type YearCount = { year: number; titled: number; dated: number; inferred: number };

/** Every year with at least one episode or inferred broadcast. */
export async function fetchYears(): Promise<YearCount[]> {
  return sql<YearCount[]>`
    SELECT air_year AS year,
      COUNT(*) FILTER (WHERE NOT is_placeholder)::int AS titled,
      COUNT(*) FILTER (WHERE NOT is_placeholder AND air_precision = 'day')::int AS dated,
      COUNT(*) FILTER (WHERE is_placeholder)::int AS inferred
    FROM episodes WHERE air_year IS NOT NULL
    GROUP BY air_year ORDER BY air_year`;
}

export type CalendarYear = {
  /** Titled episodes by ISO date. */
  days: Map<string, EpisodeCardData[]>;
  /** Broadcast days placed by the season calendar, titles unknown. */
  inferred: Set<string>;
  /** Titled episodes where only the year is on record. */
  undated: EpisodeCardData[];
  shows: { slug: string; name: string; episodes: number }[];
};

export async function fetchYear(year: number): Promise<CalendarYear> {
  const rows = await sql`
    SELECT id, title, show_slug, show_name, air_date::text AS air_date, air_year, air_precision, photo_url, is_placeholder
    FROM episodes WHERE air_year = ${year}
    ORDER BY air_date NULLS LAST, season, episode_number, id`;
  const days = new Map<string, EpisodeCardData[]>();
  const inferred = new Set<string>();
  const undated: EpisodeCardData[] = [];
  const shows = new Map<string, { slug: string; name: string; episodes: number }>();
  for (const r of rows) {
    const dated = r.air_precision === "day" && r.air_date;
    if (r.is_placeholder) {
      if (dated) inferred.add(r.air_date);
      continue;
    }
    const card = toCard(r);
    if (dated) days.set(r.air_date, [...(days.get(r.air_date) ?? []), card]);
    else undated.push(card);
    const show = shows.get(r.show_slug) ?? { slug: r.show_slug, name: r.show_name ?? r.show_slug, episodes: 0 };
    show.episodes++;
    shows.set(r.show_slug, show);
  }
  for (const iso of days.keys()) inferred.delete(iso);
  return { days, inferred, undated, shows: [...shows.values()].sort((a, b) => b.episodes - a.episodes) };
}

export type OnThisDay = { episodes: EpisodeCardData[]; inferredYears: number[] };

export async function fetchDay(month: number, day: number): Promise<OnThisDay> {
  const rows = await sql`
    SELECT id, title, show_slug, show_name, air_date::text AS air_date, air_year, air_precision, photo_url, is_placeholder
    FROM episodes
    WHERE air_precision = 'day' AND EXTRACT(MONTH FROM air_date) = ${month} AND EXTRACT(DAY FROM air_date) = ${day}
    ORDER BY air_date DESC, season, episode_number, id`;
  return {
    episodes: rows.filter((r) => !r.is_placeholder).map((r) => toCard(r)),
    inferredYears: rows.filter((r) => r.is_placeholder).map((r) => r.air_year),
  };
}

/** Titled episodes per "MM-DD", every year together. */
export async function fetchDayCounts(): Promise<Map<string, number>> {
  const rows = await sql<{ md: string; n: number }[]>`
    SELECT to_char(air_date, 'MM-DD') AS md, COUNT(*)::int AS n
    FROM episodes WHERE NOT is_placeholder AND air_precision = 'day'
    GROUP BY 1`;
  return new Map(rows.map((r) => [r.md, r.n]));
}
