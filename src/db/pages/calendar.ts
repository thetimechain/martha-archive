// Broadcast days for /calendar and /today: every show, titled episodes and inferred broadcasts apart.
import { sql } from "../client.js";
import { toCard, type EpisodeCardData } from "../../views/components/EpisodeCard.js";
import { plainTitle } from "./browse.js";

const card = (r: any): EpisodeCardData => toCard({ ...r, title: plainTitle(r.title) });

export type YearCount = { year: number; titled: number; dated: number; untitled: number };

/** Every year with at least one episode or inferred broadcast. */
export async function fetchYears(): Promise<YearCount[]> {
  return sql<YearCount[]>`
    SELECT air_year AS year,
      COUNT(*) FILTER (WHERE NOT is_placeholder)::int AS titled,
      COUNT(*) FILTER (WHERE NOT is_placeholder AND air_precision = 'day' AND grade IS DISTINCT FROM 'inferred')::int AS dated,
      COUNT(*) FILTER (WHERE is_placeholder)::int AS untitled
    FROM episodes WHERE air_year IS NOT NULL
    GROUP BY air_year ORDER BY air_year`;
}

export type CalendarYear = {
  /** Titled episodes by ISO date. Whether the date itself is inferred is on each card. */
  days: Map<string, EpisodeCardData[]>;
  /** Days that hold only untitled broadcasts placed by the season calendar. */
  untitled: Set<string>;
  /** Known to the month but not the day, by month number. */
  monthOnly: Map<number, EpisodeCardData[]>;
  /** Known only to the year. */
  undated: EpisodeCardData[];
  shows: { slug: string; name: string; episodes: number }[];
};

export async function fetchYear(year: number): Promise<CalendarYear> {
  const rows = await sql`
    SELECT id, title, show_slug, show_name, air_date::text AS air_date, air_year, air_precision, photo_url, grade, is_placeholder
    FROM episodes WHERE air_year = ${year}
    ORDER BY air_date NULLS LAST, season, episode_number, id`;
  return arrangeYear(rows);
}

/** Sorts a year's rows by how closely each is dated. The 1st that stands in for an unknown day is never read as a day. */
export function arrangeYear(rows: Iterable<any>): CalendarYear {
  const days = new Map<string, EpisodeCardData[]>();
  const untitled = new Set<string>();
  const monthOnly = new Map<number, EpisodeCardData[]>();
  const undated: EpisodeCardData[] = [];
  const shows = new Map<string, { slug: string; name: string; episodes: number }>();
  for (const r of rows) {
    const dated = r.air_precision === "day" && r.air_date;
    if (r.is_placeholder) {
      if (dated) untitled.add(r.air_date);
      continue;
    }
    const episode = card(r);
    if (dated) days.set(r.air_date, [...(days.get(r.air_date) ?? []), episode]);
    else if (r.air_precision === "month" && r.air_date) {
      const month = Number(r.air_date.slice(5, 7));
      monthOnly.set(month, [...(monthOnly.get(month) ?? []), episode]);
    } else undated.push(episode);
    const show = shows.get(r.show_slug) ?? { slug: r.show_slug, name: r.show_name ?? r.show_slug, episodes: 0 };
    show.episodes++;
    shows.set(r.show_slug, show);
  }
  for (const iso of days.keys()) untitled.delete(iso);
  return { days, untitled, monthOnly, undated, shows: [...shows.values()].sort((a, b) => b.episodes - a.episodes) };
}

export type OnThisDay = { episodes: EpisodeCardData[]; untitledYears: number[] };

export async function fetchDay(month: number, day: number): Promise<OnThisDay> {
  const rows = await sql`
    SELECT id, title, show_slug, show_name, air_date::text AS air_date, air_year, air_precision, photo_url, grade, is_placeholder
    FROM episodes
    WHERE air_precision = 'day' AND EXTRACT(MONTH FROM air_date) = ${month} AND EXTRACT(DAY FROM air_date) = ${day}
    ORDER BY air_date DESC, season, episode_number, id`;
  return {
    episodes: rows.filter((r) => !r.is_placeholder).map(card),
    untitledYears: rows.filter((r) => r.is_placeholder).map((r) => r.air_year),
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
