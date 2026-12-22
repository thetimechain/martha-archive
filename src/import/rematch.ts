// Repairs which marthastewart.tv video each Martha Stewart Living episode points at.
// Reads and writes only the database. A dry run does the same work and rolls it back.
import "dotenv/config";
import type { TransactionSql } from "postgres";
import { programTitle } from "../lib/honesty.js";
import { MERGED_PLACES, REMOVED_PEOPLE, REMOVED_PLACES } from "../lib/merged-entities.js";
import { MERGED_EPISODES } from "../lib/merged-episodes.js";
import { MATCH } from "../lib/rundown.js";
import { regrade } from "./regrade.js";

export type Code = { season: number; code: number };

const LAST_NUMBERED_SEASON = 4;
const LAST_DATED_SEASON = 9;

/** Monday of week 1 for the seasons whose video codes are week and weekday. */
const WEEK_ONE: Record<number, string> = {
  5: "1997-09-08",
  6: "1998-09-07",
  7: "1999-09-06",
  8: "2000-09-04",
  9: "2001-09-03",
};
const DAY_MS = 86_400_000;
/** Seconds. The shortest coded programme listed runs 11:31; the longest clip, 10:08. */
const SHORTEST_PROGRAMME = 660;
const SEASON_START_YEAR = 1992;

/** "MSL Season 7 Episode 253V" or ".../msl7253v" -> season 7, code 253. */
export function videoCode(title: string | null, slug: string | null): Code | null {
  const t = title?.match(/^MSL\s+S(?:eason)?\s*(\d+)\s*E(?:pisode)?\s*(\d+)V/i);
  if (t) return { season: Number(t[1]), code: Number(t[2]) };
  const s = slug?.match(/^msl-?s?(\d{1,2})-?e?(\d{3})(?=v|-|$)/i);
  return s ? { season: Number(s[1]), code: Number(s[2]) } : null;
}

/** The code a weekday broadcast of seasons 5-9 carries: week 25, Wednesday -> 253. */
export function airCode(season: number | null, airDate: string | null, precision: string | null): number | null {
  const start = season === null ? undefined : WEEK_ONE[season];
  if (!start || !airDate || precision !== "day") return null;
  const days = Math.round((Date.parse(airDate) - Date.parse(start)) / DAY_MS);
  const day = (days % 7) + 1;
  return days < 0 || day > 5 ? null : (Math.floor(days / 7) + 1) * 10 + day;
}

/** The date a week-and-weekday code stands for. */
export function codeDate({ season, code }: Code): string | null {
  const start = WEEK_ONE[season];
  const week = Math.floor(code / 10);
  const day = code % 10;
  if (!start || week < 1 || week > 52 || day < 1 || day > 5) return null;
  return new Date(Date.parse(start) + ((week - 1) * 7 + day - 1) * DAY_MS).toISOString().slice(0, 10);
}

const STOP = new Set(
  "a an the and or of with for to in on at by from as is that this part parts pt gt cow qc hqc htc dyk tow ft fte com how make making made good thing tip tips cookie week tool field trip quick cuisine did you know day special show your her his martha stewart guest chef recipe recipes segment one two three using use".split(" "),
);

function stem(t: string): string {
  if (t.length > 4 && t.endsWith("ies")) return `${t.slice(0, -3)}y`;
  if (t.length > 4 && /(ch|sh|ss|x|o)es$/.test(t)) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

export function tokens(text: string): Set<string> {
  const words = text.toLowerCase().replace(/['’]s?\b/g, "").match(/[a-z0-9]+/g) ?? [];
  return new Set(words.filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)).map(stem));
}

/** How many of the title's segments share at least half their words with one rundown line. */
export function titleHits(title: string, rundown: string | null): { hits: number; of: number } {
  const list = (parts: string[]) => parts.map(tokens).filter((s) => s.size);
  const segments = list(title.split(/[;·]/));
  const lines = list((rundown ?? "").split(/\r?\n/));
  const names = (s: Set<string>, l: Set<string>) => [...s].filter((w) => l.has(w)).length / Math.min(s.size, l.size) >= 0.5;
  return { hits: segments.filter((s) => lines.some((l) => names(s, l))).length, of: segments.length };
}

export type EpisodeRow = {
  id: string;
  provenance: string;
  season: number | null;
  episode_number: number | null;
  title: string;
  air_date: string | null;
  air_precision: string | null;
  mst_vhx_id: number | null;
};
export type Video = { vhx_id: number; title: string | null; slug: string | null; rundown: string | null; duration_seconds?: number | null };
export type Match = { vhxId: number; score: string };
export type Plan = {
  /** Every episode that keeps or gains a video. */
  matches: Map<string, Match>;
  /** Removed record -> the record that keeps its video. */
  merged: Map<string, string>;
  counts: Record<string, number>;
};

const key = (season: number, code: number) => `${season}/${code}`;

/** Decides the whole table at once: one video per episode, one episode per video. */
export function planMatches(episodes: EpisodeRow[], videos: Video[]): Plan {
  const codes = new Map(videos.map((v) => [v.vhx_id, videoCode(v.title, v.slug)]));
  const byCode = new Map<string, Video[]>();
  for (const v of videos) {
    const c = codes.get(v.vhx_id);
    if (c) byCode.set(key(c.season, c.code), [...(byCode.get(key(c.season, c.code)) ?? []), v]);
  }
  const counts: Record<string, number> = { twoOrMoreHits: 0, oneHit: 0, noHits: 0, noRundown: 0, noVideo: 0, lostToSameDate: 0, undated: 0 };
  const matches = new Map<string, Match>();
  const claims = new Map<number, { episode: EpisodeRow; hits: number; match: Match; bucket: string }[]>();
  const seeds = episodes.filter((e) => e.provenance === "seed").sort((a, b) => a.id.localeCompare(b.id));

  for (const e of seeds) {
    if (e.season === null) continue;
    if (e.season <= LAST_NUMBERED_SEASON || e.season > LAST_DATED_SEASON) {
      const found = byCode.get(key(e.season, e.episode_number ?? -1)) ?? [];
      const video = found.find((v) => v.vhx_id === e.mst_vhx_id) ?? found[0];
      if (video) matches.set(e.id, { vhxId: video.vhx_id, score: `1.000:${e.season <= LAST_NUMBERED_SEASON ? MATCH.episodeCode : MATCH.unreviewed}` });
      continue;
    }
    const code = airCode(e.season, e.air_date, e.air_precision);
    if (code === null) {
      counts.undated!++;
      continue;
    }
    const scored = (byCode.get(key(e.season, code)) ?? [])
      .map((video) => ({ video, ...titleHits(e.title, video.rundown) }))
      .sort((a, b) => b.hits - a.hits || Number(b.video.vhx_id === e.mst_vhx_id) - Number(a.video.vhx_id === e.mst_vhx_id) || a.video.vhx_id - b.video.vhx_id);
    const best = scored[0];
    if (!best) {
      counts.noVideo!++;
      continue;
    }
    const hasRundown = !!best.video.rundown?.trim();
    const bucket = !hasRundown ? "noRundown" : best.hits > 1 ? "twoOrMoreHits" : best.hits ? "oneHit" : "noHits";
    const reason = !hasRundown ? MATCH.airDateNoRundown : best.hits ? MATCH.airDate : MATCH.airDateUnmatched;
    const match = { vhxId: best.video.vhx_id, score: `${(best.of ? best.hits / best.of : 0).toFixed(3)}:${reason}` };
    claims.set(match.vhxId, [...(claims.get(match.vhxId) ?? []), { episode: e, hits: best.hits, match, bucket }]);
  }
  for (const rivals of claims.values()) {
    const [winner, ...rest] = rivals.sort((a, b) => b.hits - a.hits || a.episode.id.localeCompare(b.episode.id));
    matches.set(winner!.episode.id, winner!.match);
    counts[winner!.bucket]!++;
    counts.lostToSameDate! += rest.length;
  }

  const owner = new Map([...matches].map(([id, m]) => [m.vhxId, id]));
  const merged = new Map<string, string>();
  for (const e of episodes) {
    if (e.provenance === "seed" || e.mst_vhx_id === null) continue;
    const c = codes.get(e.mst_vhx_id);
    // Two uploads of one programme count as the same video.
    const same = c ? (byCode.get(key(c.season, c.code)) ?? []).map((v) => owner.get(v.vhx_id)).find(Boolean) : undefined;
    const kept = owner.get(e.mst_vhx_id) ?? same;
    if (kept) merged.set(e.id, kept);
    else matches.set(e.id, { vhxId: e.mst_vhx_id, score: `1.000:${MATCH.ownVideo}` });
  }
  return { matches, merged, counts };
}

export type NewRecord = EpisodeRow & Code;

/** Programmes no episode owns get a record of their own, as the original crawl gave the rest. */
export function planRecords(plan: Pick<Plan, "matches">, videos: Video[]): NewRecord[] {
  const codeOf = (v: Video) => videoCode(v.title, v.slug);
  const owned = new Set([...plan.matches.values()].map((m) => m.vhxId));
  const taken = new Set(videos.filter((v) => owned.has(v.vhx_id)).flatMap((v) => codeOf(v) ?? []).map((c) => key(c.season, c.code)));
  const out: NewRecord[] = [];
  for (const v of videos) {
    const c = codeOf(v);
    if (!c || !v.title || (v.duration_seconds ?? 0) < SHORTEST_PROGRAMME || taken.has(key(c.season, c.code))) continue;
    taken.add(key(c.season, c.code));
    out.push({
      ...c,
      id: `mst-msl${c.season}${String(c.code).padStart(3, "0")}v`,
      provenance: "marthastewart-tv",
      episode_number: c.code,
      title: v.title,
      air_date: null,
      air_precision: "year",
      mst_vhx_id: v.vhx_id,
    });
  }
  return out;
}

/** Field-trip segments that are named after the place itself. Every other `ft-` entry is a segment title. */
const FIELD_TRIP_PLACES = new Set([
  "ft-browne-trading-seafood",
  "ft-chinatown",
  "ft-diane-wallaces-garden",
  "ft-garden-valley-roses",
  "ft-japanese-stroll-garden-tour",
  "ft-jimtown-general-store",
  "ft-kurowyckys-smoked-ham",
  "ft-little-india-jackson-heights",
  "ft-north-american-bear-company",
  "ft-pasta-nostra",
  "ft-the-monogram-shop",
]);

const NOT_ENTITIES = new Set([
  // First names the extractor completed with the segment they appeared in.
  "chris-storing-linens",
  "gail-origami",
  "leon-standing-rib-roast",
  "sean-succulent-sphere",
  // Credited only as a "plausible match" for a guest called Sean.
  "sean-conway",
  // Segment titles that end in a word the extractor took for a kind of place.
  "aging-drawer-hardware",
  "apple-orchard",
  "bonsai-nursery",
  "farmers-market",
  "fig-nursery",
  "morning-market",
  "planning-greenhouse",
  "winter-antiques",
]);

export type Entity = { slug: string; name: string; entity_type: string; role: string | null };
export type Link = { episode_id: string; entity_slug: string; source: string; context: string | null };

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Slug -> the entity it becomes, or null when it is not a person or place at all. */
export function resolveEntities(entities: Entity[]): Map<string, string | null> {
  const slugs = new Set(entities.map((e) => e.slug));
  const personByName = new Map<string, string>();
  const out = new Map<string, string | null>();
  for (const e of [...entities].sort((a, b) => (b.role?.length ?? 0) - (a.role?.length ?? 0) || a.slug.localeCompare(b.slug))) {
    const target = MERGED_PLACES[e.slug];
    if (NOT_ENTITIES.has(e.slug)) out.set(e.slug, null);
    else if (target && slugs.has(target)) out.set(e.slug, target);
    else if (e.slug.startsWith("ft-") && !FIELD_TRIP_PLACES.has(e.slug) && !e.role) out.set(e.slug, null);
    else if (e.entity_type === "person") {
      const kept = personByName.get(fold(e.name)) ?? e.slug;
      personByName.set(fold(e.name), kept);
      out.set(e.slug, kept);
    } else out.set(e.slug, e.slug);
  }
  return out;
}

const PLAYLIST = "collection:";
const PLAYLIST_NAMED = "playlist-named";
/** How the listings name the people who have a playlist. */
const NAMED: Record<string, RegExp> = {
  "marc-morrone": /\bmorrone\b|\bask marc\b/i,
  "mrs-kostyra": /\bkostyra\b/i,
};

export type Listing = { title: string | null; rundown: string | null; episodeTitle: string | null };

/** The words that name the person, when the video or its episode has them. Credits resting on a playlist are worked out again by playlistCredits. */
export function namedCredit(link: Link, listing: Listing): Link | null {
  if (link.source === PLAYLIST_NAMED) return null;
  if (!link.source.startsWith(PLAYLIST)) return link;
  const name = NAMED[link.entity_slug];
  if (!name) return null;
  if (listing.title && name.test(listing.title)) return { ...link, source: "video-title", context: listing.title };
  const line = listing.rundown?.split(/\r?\n/).find((l) => name.test(l));
  if (line) return { ...link, source: "rundown", context: line.trim() };
  return listing.episodeTitle && name.test(listing.episodeTitle) ? { ...link, source: "episode-title", context: null } : null;
}

/** Episodes in a person's playlist that are not theirs, by "person episode". */
const NOT_THEIRS: Record<string, string> = {
  "marc-morrone martha-stewart-living-s01e24": "February 1994, years before he joined; its one pet segment is about ant-free bowls",
};

export type PlaylistItem = { playlist: string; vhx_id: number };

/** A playlist named for a person credits them on its episodes, unless a credit says more. One that names nobody credits nobody. */
export function playlistCredits(items: PlaylistItem[], plan: Pick<Plan, "matches">, people: Set<string>, credits: Link[]): Link[] {
  const owner = new Map([...plan.matches].map(([id, m]) => [m.vhxId, id]));
  const credited = new Set(credits.map((l) => `${l.entity_slug} ${l.episode_id}`));
  const out: Link[] = [];
  for (const { playlist, vhx_id } of items) {
    const episode = owner.get(vhx_id);
    for (const [slug, name] of Object.entries(NAMED)) {
      const k = `${slug} ${episode}`;
      if (!episode || !people.has(slug) || !name.test(playlist) || credited.has(k) || NOT_THEIRS[k]) continue;
      credited.add(k);
      out.push({ episode_id: episode, entity_slug: slug, source: PLAYLIST_NAMED, context: playlist });
    }
  }
  return out;
}

/** A credit belongs to the video it was read from, so it follows the video to its episode. */
export function moveLinks(links: Link[], videoOf: Map<string, number>, plan: Pick<Plan, "matches">, entity: Map<string, string | null>): Link[] {
  const owner = new Map([...plan.matches].map(([id, m]) => [m.vhxId, id]));
  const out = new Map<string, Link>();
  for (const l of links) {
    const slug = entity.get(l.entity_slug);
    const video = videoOf.get(l.episode_id);
    const episode = video === undefined ? undefined : owner.get(video);
    if (!slug || !episode) continue;
    const k = `${episode} ${slug}`;
    if (!out.has(k)) out.set(k, { ...l, episode_id: episode, entity_slug: slug });
  }
  return [...out.values()];
}

function check(ok: boolean, message: string): void {
  if (!ok) throw new Error(`refusing to save: ${message}`);
}

const TABLES = ["episodes", "mst_collection_items", "mst_entities", "mst_episode_entities"];

async function fingerprint(tx: TransactionSql): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of TABLES) {
    const [row] = await tx.unsafe<{ h: string }[]>(`SELECT count(*) || ' rows ' || md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) AS h FROM ${t} t`);
    out[t] = row!.h;
  }
  return out;
}

async function linkSummary(tx: TransactionSql) {
  const [row] = await tx<Record<string, number>[]>`
    SELECT (SELECT count(*)::int FROM episodes) AS "episodes",
           (SELECT count(*)::int FROM episodes WHERE provenance <> 'seed') AS "records made from videos",
           (SELECT count(*)::int FROM episodes WHERE mst_vhx_id IS NOT NULL) AS "episodes with a video",
           (SELECT count(*)::int FROM episodes WHERE photo_url IS NOT NULL) AS "episodes with a photo",
           (SELECT count(*)::int FROM mst_collection_items WHERE episode_id IS NOT NULL) AS "playlist items linked",
           (SELECT count(*)::int FROM mst_entities WHERE entity_type = 'person') AS "people",
           (SELECT count(*)::int FROM mst_entities WHERE entity_type = 'place') AS "places",
           (SELECT count(*)::int FROM mst_episode_entities) AS "people and place credits"`;
  return row!;
}

export async function rematch(tx: TransactionSql) {
  const before = await fingerprint(tx);
  const countsBefore = await linkSummary(tx);
  // First, so that a date known only to the month is not matched to the video of the 1st.
  await regrade(tx);

  const stored = await tx<EpisodeRow[]>`
    SELECT id, provenance, season, episode_number, title, to_char(air_date, 'YYYY-MM-DD') AS air_date, air_precision, mst_vhx_id
    FROM episodes WHERE show_slug = 'martha-stewart-living'`;
  const videos = await tx<(Video & { photo_url: string | null; photo_source_url: string | null; duration_seconds: number | null })[]>`
    SELECT DISTINCT ON (vhx_id) vhx_id, title, canonical_slug AS slug, description AS rundown, photo_url, photo_source_url, duration_seconds
    FROM mst_collection_items ORDER BY vhx_id, id`;
  const plan = planMatches(stored, videos);
  const { matches, merged, counts } = plan;
  const added = planRecords(plan, videos);
  for (const r of added) matches.set(r.id, { vhxId: r.mst_vhx_id!, score: `1.000:${MATCH.ownVideo}` });
  const episodes = [...stored, ...added];

  const linked = counts.twoOrMoreHits! + counts.oneHit! + counts.noHits! + counts.noRundown!;
  check(linked >= 600 && linked <= 680, `${linked} dated episodes of seasons 5-9 have a video, expected about 636`);
  check(counts.twoOrMoreHits! + counts.oneHit! >= 540, `only ${counts.twoOrMoreHits! + counts.oneHit!} rundowns name their episode's segments`);
  check(new Set([...matches.values()].map((m) => m.vhxId)).size === matches.size, "two episodes share a video");
  for (const [id, kept] of merged) check(MERGED_EPISODES[id] === kept, `${id} -> ${kept} has no redirect in src/lib/merged-episodes.ts`);

  check(added.length <= 40, `${added.length} programmes have no episode, expected 34 at most`);
  const taken = new Set([...stored.map((e) => e.id), ...Object.keys(MERGED_EPISODES)]);
  for (const r of added) check(!taken.has(r.id), `the id ${r.id} is already used`);
  if (added.length) {
    const byId = new Map(videos.map((v) => [v.vhx_id, v]));
    const rows = added.map((r) => ({
      ...r,
      description: byId.get(r.mst_vhx_id!)!.rundown || null,
      shown: programTitle(r.title) ?? r.title,
      year: SEASON_START_YEAR + r.season,
      runtime: Math.round(byId.get(r.mst_vhx_id!)!.duration_seconds! / 60),
      network: r.season <= LAST_DATED_SEASON ? "Syndicated / CBS" : null,
      url: `https://www.marthastewart.tv/videos/${byId.get(r.mst_vhx_id!)!.slug}`,
    }));
    await tx`
      INSERT INTO episodes (id, show_slug, show_id, show_name, season, episode_number, title, source_title, air_year, air_precision,
                            runtime_minutes, network, streaming, description, confidence, single_source, sources, provenance)
      SELECT v.id, 'martha-stewart-living', (SELECT id FROM shows WHERE slug = 'martha-stewart-living'), 'Martha Stewart Living', v.season, v.code,
             v.shown, v.title, v.year, 'year', v.runtime, v.network, ARRAY['marthastewart.tv'], v.description, 'inferred', true, ARRAY[v.url], 'marthastewart-tv'
      FROM jsonb_to_recordset(${tx.json(rows)}::jsonb) AS v(id text, season int, code int, title text, shown text, year int, runtime int, network text, url text, description text)`;
  }

  // Credits are read off the videos the stored rows pointed at, before anything moved.
  const videoOf = new Map(stored.filter((e) => e.mst_vhx_id !== null).map((e) => [e.id, e.mst_vhx_id!]));
  const byId = new Map(videos.map((v) => [v.vhx_id, v]));
  const links = await tx<Link[]>`SELECT episode_id, entity_slug, source, context FROM mst_episode_entities ORDER BY id`;
  const entities = await tx<Entity[]>`SELECT slug, name, entity_type, role FROM mst_entities`;
  const resolved = resolveEntities(entities);
  const titleOf = new Map(episodes.map((e) => [e.id, e.title]));
  const followed = moveLinks(links, videoOf, plan, resolved);
  check(followed.length >= links.length * 0.5, `credits would fall from ${links.length} to ${followed.length}`);
  const credits = followed.flatMap((l) => {
    const v = byId.get(matches.get(l.episode_id)!.vhxId);
    return namedCredit(l, { title: v?.title ?? null, rundown: v?.rundown ?? null, episodeTitle: titleOf.get(l.episode_id) ?? null }) ?? [];
  });
  const playlistItems = await tx<PlaylistItem[]>`
    SELECT c.name AS playlist, i.vhx_id FROM mst_collection_items i JOIN mst_collections c ON c.slug = i.collection_slug ORDER BY c.id, i.position, i.id`;
  const fromPlaylists = playlistCredits(playlistItems, plan, new Set([...resolved.values()].flatMap((slug) => slug ?? [])), credits);
  const moved = [...credits, ...fromPlaylists];

  const rows = episodes
    .filter((e) => !merged.has(e.id))
    .map((e) => {
      const m = matches.get(e.id);
      const v = m && byId.get(m.vhxId);
      check(!m || !!v, `video ${m?.vhxId} is in no playlist`);
      return { id: e.id, vhx_id: v?.vhx_id ?? null, slug: v?.slug ?? null, score: m?.score ?? null, duration: v?.duration_seconds ?? null, photo: v?.photo_url ?? null, source: v?.photo_source_url ?? null };
    });
  await tx`
    UPDATE episodes e SET
      mst_vhx_id = v.vhx_id, mst_canonical_slug = v.slug, mst_canonical_url = 'https://www.marthastewart.tv/videos/' || v.slug,
      mst_match_score = v.score, mst_duration_seconds = v.duration, photo_url = v.photo, photo_url_source = v.source, updated_at = now()
    FROM jsonb_to_recordset(${tx.json(rows)}::jsonb) AS v(id text, vhx_id int, slug text, score text, duration int, photo text, source text)
    WHERE e.id = v.id
      AND (e.mst_vhx_id, e.mst_canonical_slug, e.mst_match_score, e.mst_duration_seconds, e.photo_url, e.photo_url_source)
          IS DISTINCT FROM (v.vhx_id, v.slug, v.score, v.duration, v.photo, v.source)`;
  await tx`
    UPDATE mst_collection_items i SET episode_id = o.id
    FROM (SELECT DISTINCT v.vhx_id, e.id FROM mst_collection_items v LEFT JOIN episodes e ON e.mst_vhx_id = v.vhx_id AND e.id <> ALL(${[...merged.keys()]}::text[])) o
    WHERE i.vhx_id = o.vhx_id AND i.episode_id IS DISTINCT FROM o.id`;

  const linkKey = (l: Link) => JSON.stringify([l.episode_id, l.entity_slug, l.source, l.context]);
  if (links.map(linkKey).sort().join("\n") !== moved.map(linkKey).sort().join("\n")) {
    await tx`DELETE FROM mst_episode_entities`;
    await tx`
      INSERT INTO mst_episode_entities (episode_id, entity_slug, source, context)
      SELECT episode_id, entity_slug, source, context
      FROM jsonb_to_recordset(${tx.json(moved)}::jsonb) AS l(episode_id text, entity_slug text, source text, context text)`;
  }
  // A merged entity keeps the fuller description.
  for (const e of entities) {
    const kept = resolved.get(e.slug);
    if (kept && kept !== e.slug && e.role) {
      await tx`UPDATE mst_entities SET role = ${e.role} WHERE slug = ${kept} AND length(coalesce(role, '')) < length(${e.role}::text)`;
    }
  }
  await tx`DELETE FROM mst_entities WHERE slug = ANY(${entities.filter((e) => resolved.get(e.slug) !== e.slug).map((e) => e.slug)}::text[])`;
  await tx`
    UPDATE mst_entities m SET mentions = c.n
    FROM (SELECT slug, (SELECT count(DISTINCT episode_id)::int FROM mst_episode_entities l WHERE l.entity_slug = slug) AS n FROM mst_entities) c
    WHERE m.slug = c.slug AND m.mentions <> c.n`;
  await tx`DELETE FROM mst_entities WHERE mentions = 0 AND length(coalesce(role, '')) <= 60`;

  await tx`DELETE FROM episodes WHERE provenance = 'marthastewart-tv' AND id = ANY(${[...merged.keys()]}::text[])`;

  // A video's week-and-day code gives the date; nothing states it, so regrade marks it inferred.
  const dates = episodes.flatMap((e) => {
    if (e.provenance === "seed" || merged.has(e.id) || e.mst_vhx_id === null) return [];
    const code = videoCode(byId.get(e.mst_vhx_id)?.title ?? null, byId.get(e.mst_vhx_id)?.slug ?? null);
    const date = code && codeDate(code);
    return date ? [{ id: e.id, date }] : [];
  });
  await tx`
    UPDATE episodes e SET air_date = v.date, air_year = extract(year FROM v.date), air_month = extract(month FROM v.date), air_precision = 'day'
    FROM jsonb_to_recordset(${tx.json(dates)}::jsonb) AS v(id text, date date)
    WHERE e.id = v.id AND e.air_date IS DISTINCT FROM v.date`;
  // The crawl wrote this from the season number alone, and the seed records of the same seasons disagree.
  await tx`UPDATE episodes SET network = NULL WHERE provenance = 'marthastewart-tv' AND network = 'Hallmark Channel'`;

  await regrade(tx);

  const left = new Set((await tx<{ slug: string }[]>`SELECT slug FROM mst_entities`).map((e) => e.slug));
  for (const e of entities) {
    if (left.has(e.slug)) continue;
    const redirects = e.entity_type === "person" ? REMOVED_PEOPLE.has(e.slug) : REMOVED_PLACES.has(e.slug) || left.has(MERGED_PLACES[e.slug] ?? "");
    check(redirects, `the address of ${e.slug} has no redirect in src/lib/merged-entities.ts`);
  }

  const gone = Object.keys(MERGED_EPISODES);
  const [state] = await tx<{ left: number; kept: number }[]>`
    SELECT (SELECT count(*)::int FROM episodes WHERE id = ANY(${gone})) AS left,
           (SELECT count(*)::int FROM episodes WHERE id = ANY(${[...new Set(Object.values(MERGED_EPISODES))]})) AS kept`;
  check(state!.left === 0, `${state!.left} redirected records still exist`);
  check(state!.kept === new Set(Object.values(MERGED_EPISODES)).size, "a redirect points at a missing episode");

  const after = await fingerprint(tx);
  const changed = TABLES.filter((t) => before[t] !== after[t]);
  const creditsLost = links.filter((l) => resolved.get(l.entity_slug) && !followed.some((m) => m.source === l.source && m.context === l.context && m.entity_slug === resolved.get(l.entity_slug)));
  const unowned = videos.filter((v) => videoCode(v.title, v.slug) && ![...matches.values()].some((m) => m.vhxId === v.vhx_id));
  if (changed.length) {
    await tx`
      INSERT INTO import_runs (finished_at, source_files, rows_per_table)
      VALUES (now(), ${tx.json(["rematch"])}, ${tx.json(await linkSummary(tx))})`;
  }
  return { plan, countsBefore, countsAfter: await linkSummary(tx), changed, dated: dates.length, creditsLost, fromPlaylists: fromPlaylists.length, unowned, episodes, added };
}

class DryRun extends Error {}

async function main(apply: boolean) {
  const { migrationClient } = await import("../db/client.js");
  const pg = migrationClient();
  try {
    await pg.begin(async (tx) => {
      const r = await rematch(tx);
      const now = r.plan.matches;
      const moved = r.episodes.filter((e) => e.provenance === "seed" && e.mst_vhx_id !== null && now.get(e.id)?.vhxId !== e.mst_vhx_id);
      console.log("[rematch] seasons 5-9 by air date:", JSON.stringify(r.plan.counts));
      console.log(`[rematch] episodes given another video: ${moved.filter((e) => now.has(e.id)).length}; video removed: ${moved.filter((e) => !now.has(e.id)).length}`);
      console.log(`[rematch] video records merged into episodes: ${r.plan.merged.size}; dated from their code: ${r.dated}`);
      console.log(`[rematch] records added for programmes with no episode: ${r.added.length}; second uploads and clips left out: ${r.unowned.length} ${r.unowned.map((v) => v.slug).join(" ")}`);
      console.log(`[rematch] credits dropped with their video: ${r.creditsLost.length}`);
      console.log(`[rematch] credits resting on a playlist named for the person: ${r.fromPlaylists}`);
      console.table(Object.fromEntries(Object.keys(r.countsBefore).map((k) => [k, { before: r.countsBefore[k], after: r.countsAfter[k] }])));
      console.log(r.changed.length ? `[rematch] changed: ${r.changed.join(", ")}` : "[rematch] nothing to change");
      if (!apply) throw new DryRun();
    });
    console.log("[rematch] saved");
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
    console.log("[rematch] dry run, nothing was saved; add --apply to save");
  } finally {
    await pg.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.includes("--apply")).catch((e) => {
    console.error("[rematch] failed, nothing was saved:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
