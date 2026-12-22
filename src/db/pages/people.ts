// The directory behind /people and /places: entities and guest lists merged into one record per
// person or place, with the episodes each one is linked to. Held in memory for five minutes.
import { sql } from "../client.js";
import { formatDate, toCard, type EpisodeCardData } from "../../views/components/EpisodeCard.js";
import {
  CO_HOSTS,
  DERIVED_PLACES,
  GROUP_BY_SLUG,
  PERSON_ALIASES,
  PLACE_ALIASES,
  PLACE_GROUPS,
  PLACE_NAMES,
  ROLE_TEXT,
  episodeNote,
  isTentative,
  matchKey,
  nameSlug,
  plainBio,
  playlistNote,
  segmentName,
  shortRole,
  sortKey,
  type PlaceGroup,
} from "./directory-text.js";
import { MAY_SHOW_RUNDOWN_SQL } from "../../lib/rundown.js";
import { plainTitle } from "./browse.js";

export type Entry = {
  slug: string;
  name: string;
  kind: string;
  /** A few words saying who or what this is. */
  role: string | null;
  /** Full sentences, only when they say more than the role. */
  bio: string | null;
  shows: { slug: string; name: string }[];
  episodes: EpisodeCardData[];
  /** Matched to episodes by subject; the listings may not give the name. */
  tentative: boolean;
  /** The playlist named for them that some of their credits rest on, and how many. */
  playlist: (Playlist & { credits: number }) | null;
};
export type Person = Entry & { coHost: { slug: string; name: string } | null };
export type Place = Entry & {
  group: PlaceGroup;
  derivedFrom: Person | null;
  /** The research says what the place is. The rest are bare names and segment titles; they keep a page but are not listed. */
  listed: boolean;
};
export type Shared = { entry: Entry; shared: number };

export type Directory = {
  people: Person[];
  places: Place[];
  person(slug: string): Person | null;
  place(slug: string): Place | null;
  peopleWith(entry: Entry): Shared[];
  placesWith(entry: Entry): Shared[];
};

type EntityRow = { slug: string; name: string; kind: string; entity_type: string; role: string | null };
type LinkRow = { key: string; episode_id: string; note: string | null; playlist?: string | null; rundown?: string | null };
type Playlist = { slug: string; name: string };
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
type Draft = { slug: string; name: string; kind: string; roles: string[]; bio: string | null; notes: Map<string, string | null>; guestIn: Set<string>; listedIn: Map<string, Playlist & { rundown: string | null }> };

const TTL = 5 * 60_000;
let cached: { at: number; value: Promise<Directory> } | null = null;

export function fetchDirectory(): Promise<Directory> {
  if (!cached || Date.now() - cached.at > TTL) {
    const value = load();
    const entry = { at: Date.now(), value };
    cached = entry;
    value.catch(() => {
      if (cached === entry) cached = null;
    });
  }
  return cached.value;
}

async function load(): Promise<Directory> {
  const [entities, links, guests, episodes] = await Promise.all([
    sql<EntityRow[]>`SELECT slug, name, kind, entity_type, role FROM mst_entities ORDER BY mentions DESC, slug`,
    sql<LinkRow[]>`
      SELECT m.entity_slug AS key, m.episode_id, m.context AS note, c.slug AS playlist,
        CASE WHEN c.slug IS NOT NULL AND ${sql.unsafe(MAY_SHOW_RUNDOWN_SQL)}
          THEN (SELECT max(i.description) FROM mst_collection_items i WHERE i.vhx_id = e.mst_vhx_id) END AS rundown
      FROM mst_episode_entities m JOIN episodes e ON e.id = m.episode_id
      LEFT JOIN mst_collections c ON c.name = m.context ORDER BY m.id`,
    sql<LinkRow[]>`SELECT name AS key, episode_id, role AS note FROM episode_guests ORDER BY id`,
    sql<EpisodeColumns[]>`
      SELECT id, title, show_slug, show_name, air_date::text AS air_date, air_year, air_precision, photo_url, grade
      FROM episodes e
      WHERE NOT is_placeholder
        AND (EXISTS (SELECT 1 FROM mst_episode_entities m WHERE m.episode_id = e.id)
          OR EXISTS (SELECT 1 FROM episode_guests g WHERE g.episode_id = e.id))
      ORDER BY COALESCE(air_year, 0) DESC, (air_precision IN ('day', 'month')) DESC, air_date DESC NULLS LAST, id DESC`,
  ]);

  const people = new Map<string, Draft>();
  const places = new Map<string, Draft>();
  const slugs = { person: new Map<string, string>(), place: new Map<string, string>() };
  const draftOf = new Map<string, Draft>();

  const placeName = (e: EntityRow) => PLACE_NAMES[e.slug] ?? (e.kind.startsWith("field") ? segmentName(e.name) : e.name);
  for (const e of entities) {
    const isPerson = e.entity_type === "person";
    const nameOf = isPerson ? (x: EntityRow) => x.name : placeName;
    const book = isPerson ? people : places;
    const alias = (isPerson ? PERSON_ALIASES : PLACE_ALIASES)[e.slug];
    const target = alias ? entities.find((x) => x.slug === alias) : undefined;
    const key = matchKey(nameOf(target ?? e));
    let draft = book.get(key);
    if (!draft) {
      const head = target ?? e;
      draft = { slug: head.slug, name: nameOf(head), kind: head.kind, roles: [], bio: null, notes: new Map(), guestIn: new Set(), listedIn: new Map() };
      book.set(key, draft);
    } else if (!alias && e.slug === nameSlug(e.name)) {
      // Two rows for one name: keep the address that spells the name properly.
      draft.slug = e.slug;
    }
    if (e.role) {
      draft.roles.push(e.role);
      const bio = plainBio(e.role, e.name);
      if (bio && bio.length > (draft.bio?.length ?? 0)) draft.bio = bio;
    }
    draftOf.set(e.slug, draft);
  }
  for (const l of links) {
    const draft = draftOf.get(l.key);
    if (!draft || draft.notes.get(l.episode_id)) continue;
    draft.notes.set(l.episode_id, l.note);
    if (l.playlist) draft.listedIn.set(l.episode_id, { slug: l.playlist, name: l.note!, rundown: l.rundown ?? null });
  }
  for (const g of guests) {
    const key = matchKey(PERSON_ALIASES[nameSlug(g.key)]?.replace(/-/g, " ") ?? g.key);
    let draft = people.get(key);
    if (!draft) {
      draft = { slug: nameSlug(g.key), name: g.key, kind: "guest", roles: [], bio: null, notes: new Map(), guestIn: new Set(), listedIn: new Map() };
      people.set(key, draft);
    }
    draft.guestIn.add(g.episode_id);
    draft.listedIn.delete(g.episode_id);
    if (g.note) draft.roles.push(g.note);
    draft.notes.set(g.episode_id, g.note);
  }

  const showNames = new Map(episodes.map((e) => [e.show_slug, e.show_name ?? e.show_slug]));
  const finish = (d: Draft): Entry => {
    const own = episodes.filter((e) => d.notes.has(e.id));
    const from = [...d.listedIn.values()][0];
    const role = ROLE_TEXT[d.slug] ?? shortRole(d.roles, d.name);
    const perShow = new Map<string, number>();
    for (const e of own) perShow.set(e.show_slug, (perShow.get(e.show_slug) ?? 0) + 1);
    return {
      slug: d.slug,
      name: d.name,
      kind: d.kind,
      role,
      bio: d.bio && role && d.bio.replace(/\.$/, "").length <= role.length + 4 ? null : d.bio,
      shows: [...perShow].sort((a, b) => b[1] - a[1]).map(([slug]) => ({ slug, name: showNames.get(slug)! })),
      episodes: own.map((e) => {
        const list = d.listedIn.get(e.id);
        const note = list ? playlistNote(list.name, list.rundown) : episodeNote(d.notes.get(e.id) ?? null, e.title, d.name, d.guestIn.has(e.id));
        return toCard({ ...e, title: plainTitle(e.title) }, note);
      }),
      tentative: d.roles.some(isTentative),
      playlist: from ? { slug: from.slug, name: from.name, credits: own.filter((e) => d.listedIn.has(e.id)).length } : null,
    };
  };
  const byName = (a: Entry, b: Entry) => sortKey(a.name).localeCompare(sortKey(b.name), "en");

  const personList: Person[] = [...people.values()]
    .map((d) => {
      const entry = finish(d);
      const show = CO_HOSTS[entry.slug];
      return { ...entry, coHost: show ? { slug: show, name: showNames.get(show) ?? show } : null };
    })
    .sort(byName);
  const placeList: Place[] = [...places.values()]
    .map((d) => {
      const from = DERIVED_PLACES[d.slug];
      const derivedFrom = from ? (personList.find((p) => p.slug === from) ?? null) : null;
      if (derivedFrom) d.notes.clear();
      return { ...finish(d), group: GROUP_BY_SLUG[d.slug] ?? PLACE_GROUPS[d.kind] ?? "other", derivedFrom, listed: d.roles.length > 0 };
    })
    .sort(byName);

  // Addresses made before accents were folded ("jacques-p-pin") still work. Exact slugs are set last and win.
  const oldSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  for (const p of personList) slugs.person.set(oldSlug(p.name), p.slug);
  for (const p of placeList) slugs.place.set(oldSlug(p.name), p.slug);
  for (const p of personList) {
    slugs.person.set(nameSlug(p.name), p.slug);
    slugs.person.set(p.slug, p.slug);
  }
  for (const p of placeList) {
    slugs.place.set(nameSlug(p.name), p.slug);
    slugs.place.set(p.slug, p.slug);
  }
  for (const e of entities) slugs[e.entity_type === "person" ? "person" : "place"].set(e.slug, draftOf.get(e.slug)!.slug);
  for (const [from, to] of Object.entries(PERSON_ALIASES)) if (slugs.person.has(to)) slugs.person.set(from, slugs.person.get(to)!);
  for (const [from, to] of Object.entries(PLACE_ALIASES)) if (slugs.place.has(to)) slugs.place.set(from, slugs.place.get(to)!);

  const personBySlug = new Map(personList.map((p) => [p.slug, p]));
  const placeBySlug = new Map(placeList.map((p) => [p.slug, p]));
  const inEpisode = <T extends Entry>(list: T[]) => {
    const map = new Map<string, T[]>();
    for (const x of list) for (const e of x.episodes) map.set(e.id, [...(map.get(e.id) ?? []), x]);
    return map;
  };
  const peopleIn = inEpisode(personList);
  const placesIn = inEpisode(placeList.filter((p) => p.listed));
  const shared = (entry: Entry, index: Map<string, Entry[]>): Shared[] => {
    const count = new Map<Entry, number>();
    for (const e of entry.episodes) for (const x of index.get(e.id) ?? []) if (x !== entry) count.set(x, (count.get(x) ?? 0) + 1);
    return [...count].map(([x, n]) => ({ entry: x, shared: n })).sort((a, b) => b.shared - a.shared || byName(a.entry, b.entry));
  };

  return {
    people: personList,
    places: placeList,
    person: (slug) => personBySlug.get(slugs.person.get(slug) ?? "") ?? null,
    place: (slug) => placeBySlug.get(slugs.place.get(slug) ?? "") ?? null,
    peopleWith: (entry) => shared(entry, peopleIn),
    placesWith: (entry) => shared(entry, placesIn),
  };
}

/** The people credited in the most episodes. A show's own hosts are left out, and so is a tie that the limit would cut in two. */
export function mostCredited(people: Person[], limit: number): Person[] {
  const sorted = people.filter((p) => !p.coHost && !p.tentative && p.episodes.length > 0).sort((a, b) => b.episodes.length - a.episodes.length);
  const cut = sorted[limit]?.episodes.length ?? 0;
  const whole = sorted.slice(0, limit).filter((p) => p.episodes.length > cut);
  return whole.length ? whole : sorted.slice(0, limit);
}

/** "1997 to 2008", or a full date when there is one episode. */
export function span(episodes: EpisodeCardData[]): string | null {
  const years = episodes.map((e) => e.airYear).filter((y): y is number => typeof y === "number");
  if (!years.length) return null;
  if (episodes.length === 1) return formatDate(episodes[0]!.airDate, episodes[0]!.airYear, episodes[0]!.airPrecision);
  const [from, to] = [Math.min(...years), Math.max(...years)];
  return from === to ? String(from) : `${from} to ${to}`;
}
