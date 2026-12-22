// Shows, topics and collections. One in-memory index of the titled episodes answers every subject
// page; seasons and collections are read when asked for.
import { sql } from "../client.js";
import { toCard, type EpisodeCardData } from "../../views/components/EpisodeCard.js";
import { isGeneratedSynopsis, programTitle } from "../../lib/honesty.js";
import { MAY_SHOW_RUNDOWN_SQL, rundownSegments } from "../../lib/rundown.js";
import { stems, subjectName, subjectSlug } from "./subjects.js";
import { GROUPS, OTHER_GROUP, SUBJECTS, type Subject } from "./topic-text.js";

// ─── Wording shared by these pages ───

/** Videos known only by a program number: "MSL Season 10 Episode 123V", shown as "Season 10, program 123". */
export const isNumberOnly = (title: string) => programTitle(title) !== null || /^Season \d+, program \d+$/.test(title);
const NUMBER_ONLY = sql.unsafe(`e.title ~* '^(MSL\\s+(S(eason)?|Episode)\\s*\\d+\\s*E(pisode)?\\s*\\d+V?\\.?|Season \\d+, program \\d+)$'`);

export const plainTitle = (title: string) => programTitle(title) ?? title;

// Rundowns, and notes the research left behind.
const NOT_A_SYNOPSIS = [
  /\bMSL\d+V\b/,
  /^\s*[-+•]/,
];

/** The synopsis, or null when the text on record is a template, a rundown or a research note. */
export function realSynopsis(text: string | null | undefined): string | null {
  const s = text?.trim();
  return s && !isGeneratedSynopsis(s) && !NOT_A_SYNOPSIS.some((re) => re.test(s)) ? s : null;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** "1998 to 1999", or one year. */
export function years(first: number | null, last: number | null): string {
  if (first === null || last === null) return "Year unknown";
  return first === last ? String(first) : `${first} to ${last}`;
}

/** The years a show's episodes on record run from and to. Every page takes them from here. */
export const showYears = (s: { first_year: number; last_year: number }) => years(s.first_year, s.last_year);

/** "109 episodes with a title of 1,216 on record", or only "16 episodes" when every one has a title. */
export function tally(s: { entries: number; untitled: number; numbered: number }): string {
  const titled = s.entries - s.untitled - s.numbered;
  return titled === s.entries ? plural(s.entries, "episode") : `${plural(titled, "episode")} with a title of ${s.entries.toLocaleString("en-US")} on record`;
}

/** A season in the order it aired. */
export const seasonHref = (show: string, season: number) => `/episodes?show=${show}&season=${season}&sort=date-asc`;

/** Serves what it has and refreshes behind the reader; only the first caller ever waits. */
function keepFresh<T>(load: () => Promise<T>, ttlMs: number) {
  let kept: { value: T; at: number } | null = null;
  let pending: Promise<T> | null = null;
  const refresh = () => {
    pending ??= load()
      .then((value) => {
        kept = { value, at: Date.now() };
        return value;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
  return (): Promise<T> => {
    if (!kept) return refresh();
    if (Date.now() - kept.at > ttlMs) refresh().catch(() => {});
    return Promise.resolve(kept.value);
  };
}

// ─── The index ───

export type IndexedEpisode = {
  id: string;
  showSlug: string;
  year: number | null;
  season: number | null;
  number: number | null;
  /** Known only from a video on marthastewart.tv, so its number is a program number. */
  fromVideo: boolean;
  /** Has a program number where a title should be. */
  numberOnly: boolean;
  card: EpisodeCardData;
  guests: string[];
  tagText: string;
  text: string;
};
export type Topic = Subject & { episodes: IndexedEpisode[] };
export type Browse = {
  /** Newest first. */
  episodes: IndexedEpisode[];
  topics: Topic[];
  bySlug: Map<string, Topic>;
  /** Other addresses for a topic: "christmas" for "christmas-episodes". */
  aliases: Map<string, string>;
  /** Everyone and everywhere with an entry of their own; these are not subjects. */
  names: Set<string>;
  showNames: Map<string, string>;
  /** Each show's episodes, first to last. */
  order: Map<string, IndexedEpisode[]>;
};

const LISTED_FROM = 8;
const TTL = 10 * 60_000;

type EpisodeColumns = {
  id: string;
  title: string;
  show_slug: string;
  show_name: string | null;
  air_date: string | null;
  air_year: number | null;
  air_precision: string | null;
  photo_url: string | null;
  grade: string | null;
};
type IndexRow = EpisodeColumns & { season: number | null; episode_number: number | null; from_video: boolean; rundown: string | null };

/** Compared as whole words, with a mark between fields so that no phrase runs across two of them. */
const field = (parts: string[]) => ` ${parts.join(" | ")} `;
const has = (text: string, term: string) => text.includes(` ${term} `);

async function load(): Promise<Browse> {
  const [rows, tags, names, guests] = await Promise.all([
    sql<IndexRow[]>`
      SELECT e.id, e.title, e.show_slug, e.season, e.episode_number, e.provenance <> 'seed' AS from_video, s.name AS show_name, e.air_date::text AS air_date, e.air_year, e.air_precision, e.photo_url, e.grade,
        CASE WHEN ${sql.unsafe(MAY_SHOW_RUNDOWN_SQL)} THEN r.description END AS rundown
      FROM episodes e
      LEFT JOIN shows s ON s.slug = e.show_slug
      LEFT JOIN (SELECT vhx_id, max(description) AS description FROM mst_collection_items WHERE description ~ '\\S' GROUP BY vhx_id) r ON r.vhx_id = e.mst_vhx_id
      WHERE NOT e.is_placeholder
      ORDER BY e.air_year DESC NULLS LAST, (e.air_precision IN ('day', 'month')) DESC NULLS LAST, e.air_date DESC NULLS LAST, e.id DESC`,
    sql<{ episode_id: string; value: string }[]>`
      SELECT episode_id, topic AS value FROM episode_topics
      UNION SELECT episode_id, theme FROM episode_themes
      UNION SELECT episode_id, tag FROM episode_tags`,
    sql<{ name: string }[]>`SELECT lower(name) AS name FROM episode_guests UNION SELECT lower(name) FROM mst_entities`,
    sql<{ episode_id: string; name: string }[]>`SELECT episode_id, lower(name) AS name FROM episode_guests`,
  ]);
  const named = new Set(names.map((n) => n.name));
  const tagsOf = new Map<string, Set<string>>();
  for (const t of tags) {
    const name = subjectName(t.value);
    if (name && (!named.has(name) || name === "snoop dogg")) tagsOf.set(t.episode_id, (tagsOf.get(t.episode_id) ?? new Set()).add(name));
  }

  const guestsOf = new Map<string, string[]>();
  for (const g of guests) guestsOf.set(g.episode_id, [...(guestsOf.get(g.episode_id) ?? []), g.name]);

  const episodes = rows.map((e): IndexedEpisode => {
    const own = [...(tagsOf.get(e.id) ?? [])].map(stems);
    const segments = rundownSegments(e.rundown);
    const lines = segments.map((s) => s.title);
    return {
      id: e.id,
      showSlug: e.show_slug,
      year: e.air_year,
      season: e.season,
      number: e.episode_number,
      fromVideo: e.from_video,
      numberOnly: isNumberOnly(e.title),
      card: { ...toCard(e, isNumberOnly(e.title) && lines.length ? lines.slice(0, 3).join("; ") : null), title: plainTitle(e.title) },
      guests: guestsOf.get(e.id) ?? [],
      tagText: field(own),
      text: field([
        ...own,
        ...e.title.split(";").map(stems),
        ...lines.map(stems),
        ...(segments.some((s) => s.label === "Field trip") ? ["field trip"] : []),
      ]),
    };
  });

  const topics = SUBJECTS.map((s): Topic => ({ ...s, episodes: find(s, episodes) })).filter((t) => t.always || t.episodes.length >= LISTED_FROM);

  // Tags on eight or more episodes that no subject above claims.
  const claimed = new Set(SUBJECTS.flatMap((s) => s.terms.map(stems)));
  const other = new Map<string, string>();
  const uses = new Map<string, number>();
  for (const e of rows)
    for (const name of tagsOf.get(e.id) ?? []) {
      const key = stems(name);
      if (claimed.has(key)) continue;
      other.set(key, other.get(key) ?? name);
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  for (const [key, name] of other) {
    if ((uses.get(key) ?? 0) < LISTED_FROM) continue;
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const subject: Subject = { label, slug: subjectSlug(name), group: OTHER_GROUP, terms: [name], not: [], tagsOnly: true, shows: [], guests: [], always: false, h1: label, intro: null };
    topics.push({ ...subject, episodes: find(subject, episodes) });
  }

  const bySlug = new Map(topics.map((t) => [t.slug, t]));
  const aliases = new Map<string, string>();
  for (const t of topics)
    for (const word of [t.label, ...t.terms]) {
      const slug = subjectSlug(word);
      for (const s of [slug, slug.replace(/s$/, ""), `${slug}s`]) if (!bySlug.has(s) && !aliases.has(s)) aliases.set(s, t.slug);
    }
  return { episodes, topics, bySlug, aliases, names: named, showNames: new Map(rows.map((r) => [r.show_slug, r.show_name ?? r.show_slug])), order: broadcastOrder(episodes) };
}

/** What a season is sorted by. An episode known to the month stands at its start. */
const dayOf = (e: IndexedEpisode) => (["day", "month"].includes(e.card.airPrecision ?? "") ? (e.card.airDate ?? null) : null);

/** By season, then by date where every episode of the season has one, otherwise by number. Undated videos close their season. */
function broadcastOrder(episodes: IndexedEpisode[]): Map<string, IndexedEpisode[]> {
  const undated = new Set(episodes.filter((e) => !e.fromVideo && !dayOf(e)).map((e) => `${e.showSlug} ${e.season}`));
  const order = new Map<string, IndexedEpisode[]>();
  for (const e of episodes) order.set(e.showSlug, [...(order.get(e.showSlug) ?? []), e]);
  const compare = (a: IndexedEpisode, b: IndexedEpisode) => {
    const seasons = (a.season ?? 0) - (b.season ?? 0);
    if (seasons) return seasons;
    if (a.season === null) return (a.card.airDate ?? String(a.year)).localeCompare(b.card.airDate ?? String(b.year)) || a.id.localeCompare(b.id);
    const byDate = !undated.has(`${a.showSlug} ${a.season}`);
    const [x, y] = [dayOf(a), dayOf(b)];
    if (byDate && !x !== !y) return x ? -1 : 1;
    if (!byDate && a.fromVideo !== b.fromVideo) return a.fromVideo ? 1 : -1;
    return (byDate && x && y ? x.localeCompare(y) : 0) || (a.number ?? 0) - (b.number ?? 0) || a.id.localeCompare(b.id);
  };
  for (const list of order.values()) list.sort(compare);
  return order;
}

function find(s: Subject, episodes: IndexedEpisode[]): IndexedEpisode[] {
  const terms = s.terms.map(stems);
  const not = s.not.map(stems);
  return episodes.filter((e) => {
    if (s.shows.includes(e.showSlug) || s.guests.some((g) => e.guests.includes(g))) return true;
    let text = s.tagsOnly ? e.tagText : e.text;
    if (!terms.some((t) => has(text, t))) return false;
    for (const n of not) text = text.replaceAll(` ${n} `, " · ");
    return terms.some((t) => has(text, t));
  });
}

export const fetchBrowse = keepFresh(load, TTL);

export async function fetchTopicSlugs(): Promise<string[]> {
  return (await fetchBrowse()).topics.map((t) => t.slug);
}

export function topicGroups(b: Browse): { name: string; topics: Topic[] }[] {
  return [...GROUPS, OTHER_GROUP]
    .map((name) => ({ name, topics: b.topics.filter((t) => t.group === name) }))
    .filter((g) => g.topics.length > 0);
}

/** Subjects that share the most episodes for their size. The broadest words relate to everything, so they are left out. */
export function relatedTopics(b: Browse, topic: Topic, limit = 12): Topic[] {
  const own = new Set(topic.episodes.map((e) => e.id));
  return b.topics
    .filter((t) => t !== topic && !t.tagsOnly)
    .map((t) => ({ t, shared: t.episodes.filter((e) => own.has(e.id)).length }))
    .filter((x) => x.shared >= 2)
    .sort((x, y) => y.shared / Math.sqrt(y.t.episodes.length) - x.shared / Math.sqrt(x.t.episodes.length))
    .slice(0, limit)
    .map((x) => x.t);
}

/** The subjects a show returns to, most frequent first. The broadest words are left out. */
export function showTopics(b: Browse, showSlug: string, limit = 12): { topic: Topic; count: number }[] {
  return b.topics
    .filter((t) => !t.tagsOnly && !t.shows.includes(showSlug))
    .map((topic) => ({ topic, count: topic.episodes.filter((e) => e.showSlug === showSlug).length }))
    .filter((x) => x.count >= 2)
    .sort((x, y) => y.count - x.count || x.topic.label.localeCompare(y.topic.label))
    .slice(0, limit);
}

// ─── Shows ───

export type ShowSummary = {
  slug: string;
  name: string;
  network: string | null;
  total_episodes: number | null;
  first_year: number;
  last_year: number;
  seasons: number;
  /** Every entry on record, titled or not. */
  entries: number;
  /** Entries that stand for a broadcast nobody has a title for. */
  untitled: number;
  /** Videos known only by a program number. */
  numbered: number;
  photo_url: string | null;
};

const COUNTS = sql`
  count(*)::int AS entries,
  (count(*) FILTER (WHERE e.is_placeholder))::int AS untitled,
  (count(*) FILTER (WHERE ${NUMBER_ONLY}))::int AS numbered,
  min(e.air_year) AS first_year, max(e.air_year) AS last_year`;

/** In order of first appearance on television. */
export async function fetchShowSummaries(): Promise<ShowSummary[]> {
  return sql<ShowSummary[]>`
    SELECT s.slug, s.name, s.network, s.total_episodes, count(DISTINCT e.season)::int AS seasons, ${COUNTS},
      (SELECT photo_url FROM episodes p WHERE p.show_slug = s.slug AND p.photo_url IS NOT NULL ORDER BY (p.id = 'msl-s08e191') DESC, p.air_date LIMIT 1) AS photo_url
    FROM shows s JOIN episodes e ON e.show_slug = s.slug
    GROUP BY s.id ORDER BY min(e.air_year), s.start_year, s.name`;
}

export type SeasonSummary = {
  season: number;
  entries: number;
  untitled: number;
  numbered: number;
  first_year: number | null;
  last_year: number | null;
  photo_url: string | null;
  /** The season's own playlist on marthastewart.tv, when this site holds it. */
  collection: string | null;
  collection_items: number | null;
};

export async function fetchSeasons(showSlug: string): Promise<SeasonSummary[]> {
  return sql<SeasonSummary[]>`
    SELECT g.*, c.slug AS collection, c.items AS collection_items
    FROM (
      SELECT e.season, ${COUNTS},
        (array_agg(e.photo_url ORDER BY (${NUMBER_ONLY}), md5(e.id)) FILTER (WHERE e.photo_url IS NOT NULL))[1] AS photo_url
      FROM episodes e WHERE e.show_slug = ${showSlug} AND e.season IS NOT NULL GROUP BY e.season
    ) g
    LEFT JOIN LATERAL (
      SELECT m.slug, (SELECT count(*)::int FROM mst_collection_items i WHERE i.collection_slug = m.slug) AS items
      FROM mst_collections m
      WHERE ${showSlug} = 'martha-stewart-living' AND m.name = 'Martha Stewart Living Season ' || g.season
      ORDER BY m.sort_order LIMIT 1
    ) c ON TRUE
    ORDER BY g.season`;
}

/** Episodes with the fullest record, at most one from each season, in the order they aired. */
export async function fetchStartingPoints(showSlug: string, limit = 6): Promise<EpisodeCardData[]> {
  const rows = await sql<(EpisodeColumns & { people: string[] | null })[]>`
    WITH scored AS (
      SELECT e.id, e.title, e.show_slug, e.show_name, e.air_date, e.air_year, e.air_precision, e.photo_url, e.grade, e.season,
        (SELECT array_agg(g.name ORDER BY g.position) FROM episode_guests g WHERE g.episode_id = e.id) AS people,
        (SELECT count(*) FROM episode_guests g WHERE g.episode_id = e.id) * 3
          + (SELECT count(*) FROM mst_episode_entities x WHERE x.episode_id = e.id) * 2
          + least((SELECT count(*) FROM episode_recipes r WHERE r.episode_id = e.id), 3)
          + (e.photo_url IS NOT NULL)::int * 3 + (e.description IS NOT NULL)::int AS score
      FROM episodes e
      WHERE e.show_slug = ${showSlug} AND NOT e.is_placeholder AND NOT (${NUMBER_ONLY}) AND e.title !~* 'special$|^best of'
    ), best AS (
      SELECT DISTINCT ON (coalesce(season, air_year)) * FROM scored ORDER BY coalesce(season, air_year), score DESC, id
    ), few AS (SELECT * FROM best ORDER BY score DESC, id LIMIT ${limit})
    SELECT id, title, show_slug, show_name, air_date::text AS air_date, air_year, air_precision, photo_url, grade, people
    FROM few ORDER BY air_year, air_date NULLS LAST, id`;
  return rows.map((r) => toCard(r, r.people?.length ? `With ${r.people.slice(0, 3).join(", ")}` : null));
}

/** Every episode of a show no longer than `max`, in the order it aired; null for a longer one. */
export async function fetchWholeShow(showSlug: string, max: number): Promise<(EpisodeCardData & { season: number | null })[] | null> {
  const rows = await sql<(EpisodeColumns & { season: number | null; people: string[] | null })[]>`
    SELECT e.id, e.title, e.show_slug, e.show_name, e.air_date::text AS air_date, e.air_year, e.air_precision, e.photo_url, e.grade, e.season,
      (SELECT array_agg(g.name ORDER BY g.position) FROM episode_guests g WHERE g.episode_id = e.id) AS people
    FROM episodes e WHERE e.show_slug = ${showSlug} AND NOT e.is_placeholder
    ORDER BY e.season NULLS LAST, e.air_year, e.episode_number NULLS LAST, e.air_date, e.id
    LIMIT ${max + 1}`;
  if (rows.length === 0 || rows.length > max) return null;
  return rows.map((r) => ({ ...toCard(r, r.people?.length ? `With ${r.people.slice(0, 3).join(", ")}` : null), season: r.season }));
}

// ─── Collections ───

/** The same playlist published twice: the address kept, and the ones that now lead to it. */
const MERGED: Record<string, string[]> = {
  thanksgiving: ["thanksgiving-1"],
  christmas: ["holiday-favorites"],
  "countdown-to-christmas": ["countdown-to-christmas-1"],
  "celebrate-easter": ["easter-1"],
  "halloween-1": ["martha-s-halloween-classics", "halloween-creepy-crafts-dastardly-decor"],
  "valentine-s-day": ["valentine-s-day-1"],
  "st-patrick-s-day": ["celebrate-st-patrick-s-day"],
  "fall-favorites": ["fall-favorites-1"],
  "master-chefs": ["master-chefs-1"],
  "game-day-food-favorites": ["martha-s-game-day-favorites"],
  "green-your-life": ["green-your-life-1"],
  "bloopers-outtakes": ["martha-s-favorite-bloopers-outtakes"],
  "martha-stewart-specials": ["martha-stewart-specials-1"],
  "petkeeping-with-marc-morrone": ["petkeeping-1"],
  "big-martha-kostyra-s-family-favorite-recipes": ["big-martha-kostyra-s-family-favorite-recipes-1"],
};
const KEPT = new Map(Object.entries(MERGED).flatMap(([to, from]) => from.map((slug) => [slug, to] as const)));

const COLLECTION_NAME: Record<string, string> = {
  thanksgiving: "Thanksgiving",
  christmas: "Classic holiday favorites",
  "celebrate-easter": "Easter",
  "halloween-1": "Halloween",
  "green-your-life": "Take care: living the good long life",
  "st-patrick-s-day": "St. Patrick’s Day",
};

// The player's own shelves, not playlists.
const NOT_COLLECTIONS = ["continue-watching", "my-list", "carousel"];

export type Collection = { slug: string; name: string; items: number; videos: Set<number>; cover: string | null; season: number | null };

const straight = (name: string) => name.replace(/'/g, "’").replace(/"([^"]*)"/g, "“$1”").replace(/!:/g, ":").replace(/!/g, "");

export function mergedCollection(slug: string): string | null {
  return KEPT.get(slug) ?? null;
}

const members = (slug: string) => [slug, ...(MERGED[slug] ?? [])];

/** The playlists a reader can open, each with the videos it holds. */
export const fetchCollections = keepFresh(loadCollections, TTL);

async function loadCollections(): Promise<Collection[]> {
  const [rows, items] = await Promise.all([
    sql<{ slug: string; name: string; cover: string | null }[]>`
      SELECT slug, name, thumbnail_url AS cover FROM mst_collections ORDER BY sort_order, slug`,
    sql<{ slug: string; videos: number[] }[]>`
      SELECT collection_slug AS slug, array_agg(vhx_id) AS videos FROM mst_collection_items GROUP BY collection_slug`,
  ]);
  const videos = new Map(items.map((i) => [i.slug, i.videos]));
  // Chosen by eye where the playlist's own picture is too dark to read.
  const chosen: Record<string, string> = { "what-s-for-dinner": "/static/episode-images/medium/345898.jpg" };
  // The stand-in picture on cdn.vhx.tv is a gray box, and no page may load it.
  const cover = (slug: string) => {
    const url = rows.find((r) => r.slug === slug)?.cover ?? null;
    return url?.startsWith("https://vhx.imgix.net/") ? url : null;
  };
  return rows
    .filter((r) => !NOT_COLLECTIONS.includes(r.slug) && !KEPT.has(r.slug))
    .map((r) => {
      const slugs = [r.slug, ...(MERGED[r.slug] ?? [])];
      const season = /^Martha Stewart Living Season (\d+)$/.exec(r.name);
      const held = new Set(slugs.flatMap((s) => videos.get(s) ?? []));
      return {
        slug: r.slug,
        name: COLLECTION_NAME[r.slug] ?? straight(r.name),
        items: held.size,
        videos: held,
        cover: chosen[r.slug] ?? slugs.map(cover).find(Boolean) ?? null,
        season: season ? Number(season[1]) : null,
      };
    })
    .filter((c) => c.items > 0);
}

export type CollectionItem = {
  vhx_id: number;
  title: string | null;
  description: string | null;
  photo_url: string | null;
  watch_url: string | null;
  duration_seconds: number | null;
  episode: EpisodeCardData | null;
};

export async function fetchCollectionItems(slug: string, limit: number, offset: number): Promise<CollectionItem[]> {
  type Row = Omit<CollectionItem, "episode"> & { episode: Record<string, unknown> | null };
  const rows = await sql<Row[]>`
    SELECT i.vhx_id, i.title, i.description, i.photo_url, i.canonical_url AS watch_url, i.duration_seconds,
      CASE WHEN e.id IS NOT NULL THEN json_build_object('id', e.id, 'title', e.title, 'show_slug', e.show_slug, 'show_name', e.show_name,
        'air_date', e.air_date::text, 'air_year', e.air_year, 'air_precision', e.air_precision, 'grade', e.grade, 'photo_url', coalesce(e.photo_url, i.photo_url)) END AS episode
    FROM (
      SELECT DISTINCT ON (vhx_id) *, array_position(${members(slug)}::text[], collection_slug) AS part
      FROM mst_collection_items WHERE collection_slug = ANY(${members(slug)}::text[])
      ORDER BY vhx_id, array_position(${members(slug)}::text[], collection_slug)
    ) i
    LEFT JOIN LATERAL (
      SELECT * FROM episodes x WHERE NOT x.is_placeholder AND (x.id = i.episode_id OR x.mst_vhx_id = i.vhx_id)
      ORDER BY (x.id = i.episode_id) DESC NULLS LAST LIMIT 1
    ) e ON TRUE
    ORDER BY i.part, i.position, i.vhx_id LIMIT ${limit} OFFSET ${offset}`;
  return rows.map((r) => {
    if (!r.episode) return { ...r, episode: null };
    const card = toCard(r.episode);
    const lines = isNumberOnly(card.title) ? rundownSegments(r.description).map((s) => s.title) : [];
    return { ...r, episode: { ...card, title: plainTitle(card.title), note: lines.slice(0, 3).join("; ") || null } };
  });
}
