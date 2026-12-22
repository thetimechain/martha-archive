import { GRADES, type Grade } from "./honesty.js";
import { boundedInt, parsePage, parseYear, stripNul } from "./params.js";

export const SORTS = ["date-desc", "date-asc", "show", "title"] as const;
export type Sort = (typeof SORTS)[number];

export type EpisodeQuery = {
  q: string | undefined;
  show: string[];
  season: number | undefined;
  year: number | undefined;
  topic: string[];
  theme: string[];
  guest: string | undefined;
  tag: string[];
  /** The record's grade (see honesty.ts). The param keeps its older name. */
  confidence: Grade | undefined;
  sort: Sort;
  page: number;
  pageSize: number;
};

type Raw = string | string[] | undefined;

// Each value costs a query, so one address may not ask for thousands.
const MAX_VALUES = 10;
const MAX_LENGTH = 100;

function multi(v: Raw): string[] {
  const values = [v ?? []].flat().flatMap((s) => stripNul(s).split(","));
  return [...new Set(values.map((s) => s.trim().slice(0, MAX_LENGTH)).filter(Boolean))].slice(0, MAX_VALUES);
}

function single(v: Raw): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return (s && stripNul(s).trim().slice(0, MAX_LENGTH).trim()) || undefined;
}

function oneOf<T extends string>(allowed: readonly T[], v: Raw): T | undefined {
  const s = single(v);
  return allowed.find((a) => a === s);
}

export function parseEpisodeQuery(raw: Record<string, Raw>): EpisodeQuery {
  const show = multi(raw.show);
  return {
    q: single(raw.q),
    show,
    season: show.length === 1 ? (boundedInt(single(raw.season), 0, 999) ?? undefined) : undefined,
    year: parseYear(single(raw.year)) ?? undefined,
    topic: multi(raw.topic),
    theme: multi(raw.theme),
    guest: single(raw.guest),
    tag: multi(raw.tag),
    confidence: oneOf(GRADES, raw.confidence),
    sort: oneOf(SORTS, raw.sort) ?? "date-desc",
    page: parsePage(single(raw.page)),
    pageSize: 24,
  };
}

export function buildHref(params: EpisodeQuery, overrides: Partial<EpisodeQuery> = {}, base = "/episodes"): string {
  const p = { ...params, ...overrides };
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  for (const s of p.show) sp.append("show", s);
  if (p.season !== undefined) sp.set("season", String(p.season));
  if (p.year !== undefined) sp.set("year", String(p.year));
  for (const t of p.topic) sp.append("topic", t);
  for (const t of p.theme) sp.append("theme", t);
  if (p.guest) sp.set("guest", p.guest);
  for (const t of p.tag) sp.append("tag", t);
  if (p.confidence) sp.set("confidence", p.confidence);
  if (p.sort !== "date-desc") sp.set("sort", p.sort);
  if (p.page > 1) sp.set("page", String(p.page));
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

export function calcLastPage(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
