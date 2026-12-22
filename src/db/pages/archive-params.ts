// The archive's address, headline and search terms. Pure, so it is unit-tested without a database.
import { parseEpisodeQuery, type EpisodeQuery } from "../../lib/query.js";
import type { Grade } from "../../lib/honesty.js";

export const ARCHIVE_SORTS = ["best", "date-desc", "date-asc", "title", "show"] as const;
export type ArchiveSort = (typeof ARCHIVE_SORTS)[number];
export const SORT_LABEL: Record<ArchiveSort, string> = {
  best: "Best match",
  "date-desc": "Newest first",
  "date-asc": "Oldest first",
  title: "Title, A to Z",
  show: "By show",
};

export type ArchiveQuery = Omit<EpisodeQuery, "sort"> & { sort: ArchiveSort };

type RawQuery = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const clean = (v: string) => v.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);

export function parseArchiveQuery(raw: RawQuery): ArchiveQuery {
  const safe: RawQuery = {};
  for (const [k, v] of Object.entries(raw)) safe[k] = Array.isArray(v) ? v.map(clean) : v === undefined ? undefined : clean(v);
  const base = parseEpisodeQuery(safe);
  const asked = first(safe.sort) as ArchiveSort;
  const sort = ARCHIVE_SORTS.includes(asked) && (asked !== "best" || base.q) ? asked : defaultSort(base.q);
  return { ...base, sort };
}

export function defaultSort(q: string | undefined): ArchiveSort {
  return q ? "best" : "date-desc";
}

/** The query as name/value pairs, leaving out whatever is already the default. */
export function archiveParams(p: ArchiveQuery): [string, string][] {
  const out: [string, string][] = [];
  if (p.q) out.push(["q", p.q]);
  for (const s of p.show) out.push(["show", s]);
  if (p.season !== undefined && p.show.length === 1) out.push(["season", String(p.season)]);
  if (p.year !== undefined) out.push(["year", String(p.year)]);
  for (const t of p.topic) out.push(["topic", t]);
  for (const t of p.theme) out.push(["theme", t]);
  if (p.guest) out.push(["guest", p.guest]);
  for (const t of p.tag) out.push(["tag", t]);
  if (p.confidence) out.push(["confidence", p.confidence]);
  if (p.sort !== defaultSort(p.q)) out.push(["sort", p.sort]);
  if (p.page > 1) out.push(["page", String(p.page)]);
  return out;
}

/** Any change but a page change starts again at page 1. */
export function archiveHref(p: ArchiveQuery, change: Partial<ArchiveQuery> = {}): string {
  const next: ArchiveQuery = { ...p, page: 1, ...change };
  // "Best match" means nothing once the search is gone, and a new search starts with it.
  if ("q" in change && (next.sort === "best" || p.sort === defaultSort(p.q))) next.sort = defaultSort(next.q);
  const qs = new URLSearchParams(archiveParams(next)).toString();
  return qs ? `/episodes?${qs}` : "/episodes";
}

export function toggle(list: string[], value: string): string[] {
  const same = (x: string) => x.toLowerCase() === value.toLowerCase();
  return list.some(same) ? list.filter((x) => !same(x)) : [...list, value];
}

export type Chip = { label: string; href: string };

/** How a show's and a topic's address are written out. */
export type Names = { show: (slug: string) => string; topic: (slug: string) => string };

/** Every active filter, each with the address of the list without it. */
export function activeFilters(p: ArchiveQuery, names: Names, gradeLabel: Record<Grade, string>): Chip[] {
  const chips: Chip[] = [];
  const add = (label: string, change: Partial<ArchiveQuery>) => chips.push({ label, href: archiveHref(p, change) });
  if (p.q) add(`“${p.q}”`, { q: undefined });
  for (const s of p.show) add(names.show(s), { show: toggle(p.show, s), season: undefined });
  if (p.season !== undefined) add(`Season ${p.season}`, { season: undefined });
  if (p.year !== undefined) add(String(p.year), { year: undefined });
  for (const t of p.topic) add(names.topic(t), { topic: toggle(p.topic, t) });
  for (const t of p.theme) add(sentence(t), { theme: toggle(p.theme, t) });
  if (p.guest) add(`With ${p.guest}`, { guest: undefined });
  for (const t of p.tag) add(sentence(t), { tag: toggle(p.tag, t) });
  if (p.confidence) add(`Record: ${gradeLabel[p.confidence].toLowerCase()}`, { confidence: undefined });
  return chips;
}

export function sentence(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const PROPER = /^(Christmas|Thanksgiving|Halloween|Easter|Valentine|Italian|French|Mexican|Japanese|Middle Eastern|Southern|Snoop|Julia|Maine)/;

/** "Cakes" inside a sentence is "cakes"; "Italian cooking" stays as it is. */
export function midSentence(label: string): string {
  return PROPER.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

function list(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "12 episodes of Martha Bakes on cakes from 2015 matching “lemon”" */
export function headline(p: ArchiveQuery, total: number, names: Names): string {
  const filtered = isFiltered(p);
  if (!filtered) return "All episodes";
  let out = `${total === 0 ? "No" : total.toLocaleString("en-US")} ${total === 1 ? "episode" : "episodes"}`;
  if (p.show.length) out += ` of ${p.show.length > 2 ? `${p.show.length} shows` : list(p.show.map(names.show))}`;
  if (p.season !== undefined) out += `, season ${p.season},`;
  const subjects = [...p.topic.map((t) => midSentence(names.topic(t))), ...p.theme, ...p.tag];
  if (subjects.length) out += ` on ${list(subjects)}`;
  if (p.year !== undefined) out += ` from ${p.year}`;
  if (p.guest) out += ` with ${p.guest}`;
  if (p.q) out += ` matching “${p.q}”`;
  return out.replace(/,$/, "");
}

export function isFiltered(p: ArchiveQuery): boolean {
  return !!(p.q || p.show.length || p.season !== undefined || p.year !== undefined || p.topic.length || p.theme.length || p.guest || p.tag.length || p.confidence);
}

// ─── Search terms ───

const ACCENTED = "àáâãäåèéêëìíîïòóôõöùúûüçñ’";
const PLAIN = "aaaaaaeeeeiiiiooooouuuucn'";
export const FOLD = { from: ACCENTED, to: PLAIN };

/** Lower case, no accents, straight apostrophes. The SQL side folds with the same two strings. */
export function fold(s: string): string {
  return [...s.normalize("NFC").toLowerCase()].map((ch) => PLAIN[ACCENTED.indexOf(ch)] ?? ch).join("");
}

// Left out when the search has other words: they describe the archive, not the episode.
const COMMON = new Set("a an and at for from in of on or the to with martha marthas martha's stewart stewart's episode episodes recipe recipes".split(" "));

export function words(q: string): string[] {
  const all = [...new Set(fold(q).split(/[^\p{L}\p{N}']+/u).map((w) => w.replace(/^'+|'+$/g, "")).filter(Boolean))].slice(0, 8);
  const useful = all.filter((w) => !COMMON.has(w));
  return useful.length ? useful : all;
}

/** The part of a word shared by its singular and plural. */
function stem(w: string): string {
  if (w.length < 4 || !w.endsWith("s") || w.endsWith("ss")) return w;
  if (w.endsWith("ies") && w.length > 5) return w.slice(0, -2);
  if (/(ch|sh|x|ss|o)es$/.test(w)) return w.slice(0, -2);
  return w.replace(/'?s$/, "");
}

/**
 * A Postgres pattern for one search word, which holds only letters, digits and apostrophes.
 * Matches at the start of a word, so "tart" does not find "start", and a word of three letters only
 * whole, so "pie" does not find "piece". `loose` also finds the end of a compound: "cake" finds "cupcakes".
 */
export function wordPattern(w: string, loose = false): string {
  const s = stem(w);
  // "cherries" and "cherry" share "cherri/cherry".
  const body = /[^aeiou]y$/.test(s) ? `${s.slice(0, -1)}(y|i)` : /[^aeiou]i$/.test(s) ? `${s.slice(0, -1)}(y|i)` : s;
  if (s.length < 4) return `\\m${body}('?s|es)?\\M`;
  return loose ? `(\\m${body}|${body}(s|es)?\\M)` : `\\m${body}`;
}

export function matcher(w: string): RegExp {
  const js = wordPattern(w, true).replace(/\\m/g, "(?<![\\p{L}\\p{N}])").replace(/\\M/g, "(?![\\p{L}\\p{N}])");
  return new RegExp(js, "u");
}

export function matchesAll(text: string, ws: string[]): boolean {
  const t = fold(text);
  return ws.length > 0 && ws.every((w) => matcher(w).test(t));
}

/** A short passage of the synopsis around the first matched word. */
export function snippet(text: string, ws: string[], max = 150): string | null {
  const folded = fold(text);
  if (folded.length !== text.length) return null;
  const at = Math.min(...ws.map((w) => folded.search(matcher(w))).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return null;
  let from = text.lastIndexOf(". ", at) + 1;
  if (at - from > 80) from = text.indexOf(" ", at - 60);
  const start = from > 0 && text[from - 1] !== "." ? "…" : "";
  const rest = text.slice(from).trim();
  if (rest.length <= max) return start + rest;
  return `${start}${rest.slice(0, rest.lastIndexOf(" ", max)).replace(/[,;:.\s]+$/, "")}…`;
}
