// One episode: a single query for the record, and the in-memory indexes for everything around it.
import { sql } from "../client.js";
import { cleanSynopsis, isPersonFiledAsRecipe, segments as titleSegments, type Grade } from "../../lib/honesty.js";
import { MATCH, mayShowRundown, rundownSegments, type Segment } from "../../lib/rundown.js";
import { fetchBrowse, fetchCollections, isNumberOnly, plainTitle, realSynopsis, type Browse, type Collection, type IndexedEpisode } from "./browse.js";
import { fetchDirectory, type Person, type Place } from "./people.js";
import { stems, subjectName } from "./subjects.js";

type Row = {
  id: string;
  show_slug: string;
  show_name: string;
  season: number | null;
  episode_number: number | null;
  title: string;
  description: string | null;
  air_date: string | null;
  air_year: number | null;
  air_precision: string | null;
  runtime_minutes: number | null;
  network: string | null;
  streaming: string[] | null;
  sources: string[] | null;
  photo_url: string | null;
  watch_url: string | null;
  match_score: string | null;
  video_id: number | null;
  video_seconds: number | null;
  provenance: string;
  grade: Grade | null;
  confidence: string;
  single_source: boolean;
  is_placeholder: boolean;
  recipes: { name: string; note: string | null }[] | null;
  subjects: { kind: "topic" | "theme"; value: string }[] | null;
  rundown: string | null;
  disputed: { id: string; title: string }[] | null;
};

export type Mention = { href: string; name: string; note: string | null };
export type EpisodePage = {
  ep: Row;
  title: string;
  numberOnly: boolean;
  /** Another episode of the show has the same title. */
  sharedTitle: boolean;
  synopsis: string | null;
  segments: Segment[];
  /** The list repeats the title, because nothing fuller is on record. */
  segmentsFromTitle: boolean;
  /** How far the linked video can be called this episode. */
  video: "this" | "same-date" | "related" | null;
  recipes: { name: string; note: string | null }[];
  mentions: Mention[];
  topics: { href: string; label: string }[];
  collections: Collection[];
  previous: IndexedEpisode | null;
  next: IndexedEpisode | null;
  more: IndexedEpisode[];
};

const fetchRow = async (id: string): Promise<Row | null> => {
  const rows = await sql<Row[]>`
    SELECT e.id, e.show_slug, coalesce(s.name, e.show_name, e.show_slug) AS show_name, e.season, e.episode_number, e.title, e.description,
      e.air_date::text AS air_date, e.air_year, e.air_precision, e.runtime_minutes, e.network, e.streaming, e.sources, e.photo_url,
      e.mst_canonical_url AS watch_url, e.mst_match_score AS match_score, e.mst_vhx_id AS video_id, e.mst_duration_seconds AS video_seconds,
      e.provenance, e.grade, e.confidence, e.single_source, e.is_placeholder,
      (SELECT json_agg(json_build_object('name', r.name, 'note', r.note) ORDER BY r.position, r.id) FROM episode_recipes r WHERE r.episode_id = e.id) AS recipes,
      (SELECT json_agg(x) FROM (
        SELECT 'topic' AS kind, topic AS value FROM episode_topics WHERE episode_id = e.id
        UNION ALL SELECT 'theme', theme FROM episode_themes WHERE episode_id = e.id) x) AS subjects,
      (SELECT max(i.description) FROM mst_collection_items i WHERE i.vhx_id = e.mst_vhx_id AND i.description ~ '\\S') AS rundown,
      CASE WHEN e.number_disputed THEN (
        SELECT json_agg(json_build_object('id', d.id, 'title', d.title) ORDER BY d.id) FROM episodes d
        WHERE d.show_slug = e.show_slug AND d.season = e.season AND d.episode_number = e.episode_number AND d.id <> e.id) END AS disputed
    FROM episodes e LEFT JOIN shows s ON s.slug = e.show_slug
    WHERE e.id = ${id}`;
  return rows[0] ?? null;
};

function videoOf(ep: Row): EpisodePage["video"] {
  if (!ep.watch_url) return null;
  const how = ep.match_score?.split(":")[1] ?? "";
  if (how === MATCH.airDateUnmatched) return "same-date";
  return how === "title_cross_season" ? "related" : "this";
}

const day = (e: IndexedEpisode) => (e.card.airPrecision === "day" && e.card.airDate) || null;

/** The four nearest in the season that a reader could choose between: titled first, pictured first. */
function nearby(list: IndexedEpisode[], at: number, taken: Set<string>): IndexedEpisode[] {
  const season = list[at]!.season;
  return list
    .map((e, i) => ({ e, i, cost: Math.abs(i - at) + (e.card.photoUrl ? 0 : 40) + (e.numberOnly ? 400 : 0) }))
    .filter(({ e, i }) => i !== at && e.season === season && !taken.has(e.id))
    .sort((a, b) => a.cost - b.cost || a.i - b.i)
    .slice(0, 4)
    .sort((a, b) => a.i - b.i)
    .map(({ e }) => e);
}

function around(browse: Browse, ep: Row): Pick<EpisodePage, "previous" | "next" | "more"> {
  const list = browse.order.get(ep.show_slug) ?? [];
  if (ep.is_placeholder) {
    const dated = list.filter((e) => day(e));
    const after = dated.findIndex((e) => day(e)! > ep.air_date!);
    const split = after < 0 ? dated.length : after;
    return { previous: null, next: null, more: dated.slice(Math.max(0, split - 2), split + 2) };
  }
  const at = list.findIndex((e) => e.id === ep.id);
  if (at < 0) return { previous: null, next: null, more: [] };
  const previous = list[at - 1] ?? null;
  const next = list[at + 1] ?? null;
  return { previous, next, more: nearby(list, at, new Set([previous?.id ?? "", next?.id ?? ""])) };
}

function topicsOf(browse: Browse, ep: Row): EpisodePage["topics"] {
  const listed = browse.topics.filter((t) => t.episodes.some((e) => e.id === ep.id)).sort((a, b) => a.episodes.length - b.episodes.length);
  const claimed = new Set(listed.flatMap((t) => [t.label, ...t.terms].map(stems)));
  const rest = new Map<string, EpisodePage["topics"][number]>();
  for (const { kind, value } of ep.subjects ?? []) {
    const name = subjectName(value);
    if (!name || browse.names.has(name)) continue;
    const key = stems(name);
    if (claimed.has(key) || rest.has(key)) continue;
    rest.set(key, { label: name.charAt(0).toUpperCase() + name.slice(1), href: `/episodes?${kind}=${encodeURIComponent(value)}` });
  }
  return [...listed.map((t) => ({ label: t.label, href: `/topics/${t.slug}` })), ...rest.values()].slice(0, 12);
}

export async function fetchEpisodePage(id: string): Promise<EpisodePage | null> {
  const [ep, browse, directory, collections] = await Promise.all([fetchRow(id), fetchBrowse(), fetchDirectory(), fetchCollections()]);
  if (!ep) return null;

  const own = realSynopsis(cleanSynopsis(ep.description));
  const rundown = mayShowRundown(ep.match_score) ? rundownSegments(ep.rundown) : [];
  const listed = rundown.length ? rundown : rundownSegments(ep.description);
  const fromTitle = !listed.length && !own ? titleSegments(ep.title).map((title) => ({ title, label: null })) : [];
  const segments = listed.length ? listed : fromTitle;

  const said = segments.map((s) => ` ${stems(s.title)} `).join("|");
  const recipes = (ep.recipes ?? []).filter((r) => !isPersonFiledAsRecipe(r) && !said.includes(` ${stems(r.name)} `));

  const here = (list: (Person | Place)[], base: string): Mention[] =>
    list.flatMap((x) => {
      const card = x.episodes.find((e) => e.id === id);
      if (!card || x.tentative) return [];
      const said = card.note?.replace(/^Guest(\. |$)/, "");
      const note = said && !repeats(said, segments) ? said : x.role;
      return [{ href: `/${base}/${x.slug}`, name: x.name, note }];
    });
  const mentions = [
    ...here(directory.people.filter((p) => !p.coHost), "people"),
    ...here(directory.places.filter((p) => p.listed && !p.derivedFrom), "places"),
  ];

  return {
    ep,
    title: plainTitle(ep.title),
    numberOnly: isNumberOnly(ep.title),
    sharedTitle: (browse.order.get(ep.show_slug) ?? []).some((e) => e.id !== ep.id && e.card.title === plainTitle(ep.title)),
    synopsis: own,
    segments,
    segmentsFromTitle: fromTitle.length > 0,
    video: videoOf(ep),
    recipes,
    mentions,
    topics: topicsOf(browse, ep),
    collections: ep.video_id === null ? [] : collections.filter((c) => c.season === null && c.videos.has(ep.video_id!)),
    ...around(browse, ep),
  };
}

/** A note that only quotes a segment already in the list above it. */
function repeats(note: string, segments: Segment[]): boolean {
  const text = stems(note);
  return segments.some((s) => {
    const line = stems(s.title);
    return line.includes(text) || text.includes(line);
  });
}
