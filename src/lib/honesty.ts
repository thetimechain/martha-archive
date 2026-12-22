// How well each record is supported, and what may be shown as fact.
// Pure: used by the import's regrade pass and as a read-time fallback.

import { SYNOPSES } from "./reviewed-text.js";

/** From the best supported to the least. */
export const GRADES = ["confirmed", "single", "partial", "inferred"] as const;
export type Grade = (typeof GRADES)[number];

const PLACEHOLDER_TITLE = /^((the )?martha stewart show s\d+e\d+|season \d+ episode \d+)$/i;

const GENERATED_SYNOPSIS = [
  /^A multi-segment episode covering /,
  /showcasing the breadth that made /,
  /with her characteristic precision, offering detailed instruction/,
  /offering an immersive look at what makes this destination significant/,
  /whose specific content has not yet been catalogued/,
  /^Martha takes the show on a field trip to .*, giving viewers an inside look at its food culture/,
  /^Season 2's competitive format pits Team Martha against Team Snoop in /,
];

const FILLER_SENTENCES = [/\s*Celebrity guests judge as both hosts bring their distinct sensibilities[^.]*\./g];

export const SUBJECT_ALIASES: Record<string, string> = {
  "celebrity guest": "celebrity",
  "chocolate desserts": "chocolate",
  "french technique": "french",
  "italian technique": "italian",
  "bread baking": "bread",
  "pastry arts": "pastry",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function isPlaceholder(e: { title: string; tags?: string[] | null }): boolean {
  return PLACEHOLDER_TITLE.test(e.title.trim()) || (e.tags ?? []).includes("unconfirmed");
}

export function isGeneratedSynopsis(description: string | null | undefined): boolean {
  return !!description && GENERATED_SYNOPSIS.some((re) => re.test(description));
}

export function cleanSynopsis(description: string | null | undefined): string | null {
  if (!description || isGeneratedSynopsis(description)) return null;
  const text = FILLER_SENTENCES.reduce((t, re) => t.replace(re, ""), description).trim();
  return text || null;
}

export function segments(title: string): string[] {
  const parts = title.split(/\s*;\s*/).map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts : [];
}

export function gradeOf(e: { confidence: string; singleSource: boolean; isPlaceholder: boolean }): Grade {
  if (e.isPlaceholder) return "inferred";
  if (e.confidence === "confirmed") return e.singleSource ? "single" : "confirmed";
  return "partial";
}

export function longDate(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1] ?? ""} ${d}, ${y}`;
}

export function untitledTitle(airDate: string | null, entry?: { index: number; of: number }): string {
  const base = airDate ? `Untitled broadcast, ${longDate(airDate)}` : "Untitled broadcast";
  return entry && entry.of > 1 ? `${base}, entry ${entry.index} of ${entry.of}` : base;
}

const TAPE_LABEL = /^MSL\s+(?:S(?:eason)?|Episode)\s*(\d+)\s*E(?:pisode)?\s*(\d+)V?\.?(?:\s+(\S.{3,}))?$/i;

/** "MSL Season 9 Episode 301V Easter with Mrs. Kostyra" is a tape label: the title after the code, or "Season 9, program 301". Null for a real title. */
export function programTitle(title: string): string | null {
  const m = title.trim().match(TAPE_LABEL);
  return m ? (m[3] ?? `Season ${Number(m[1])}, program ${m[2]}`) : null;
}

export function subjectKey(value: string): string {
  const key = value.trim().toLowerCase();
  return SUBJECT_ALIASES[key] ?? value.trim();
}

/** A recipe entry that is really a person (an object carrying a `context`). */
export function isPersonFiledAsRecipe(r: unknown): r is { name: string; context: string } {
  return typeof r === "object" && r !== null && typeof (r as any).name === "string" && typeof (r as any).context === "string";
}

export const GRADE_LABEL: Record<Grade, string> = {
  confirmed: "Confirmed",
  single: "One listing",
  partial: "Partial",
  inferred: "Date inferred",
};

export const GRADE_TEXT: Record<Grade, string> = {
  confirmed: "Recorded in two or more independent sources.",
  single: "Recorded in one episode listing. It has not yet been checked against a second.",
  partial: "Documented from limited sources. Details may be incomplete.",
  inferred: "The date is inferred from the season's broadcast calendar. No listing states it.",
};

/** GRADE_TEXT for one record. Two kinds are inferred: a placeholder, and a real video whose code gives its date. */
export function gradeText(grade: Grade, isPlaceholder: boolean): string {
  if (grade !== "inferred") return GRADE_TEXT[grade];
  return isPlaceholder
    ? "This entry stands for one weekday broadcast of the season. Its date is inferred from the season's broadcast calendar; its title, guests and content have not been found in public records."
    : "The video of this program is on record. Its date is inferred from the program code, which gives the week and day of the season; no listing states it.";
}

export const YEAR_ONLY_TEXT = "The listing gives the year of this episode but not the day.";
export const MONTH_ONLY_TEXT = "The listing gives the month of this episode but not the day.";

export type GradeInput = {
  id: string;
  showSlug: string;
  title: string;
  description: string | null;
  confidence: string;
  singleSource: boolean;
  airDate: string | null;
  airPrecision: string | null;
  season: number | null;
  episodeNumber: number | null;
  tags: string[];
  /** 'marthastewart-tv' for a row made from a video listing, which never states an air date. */
  provenance?: string | null;
};

export type GradeOutput = {
  id: string;
  grade: Grade;
  isPlaceholder: boolean;
  synopsisGenerated: boolean;
  numberDisputed: boolean;
  /** What pages show. The originals go to source_title / source_description when they differ. */
  title: string;
  description: string | null;
  airPrecision: string | null;
};

/** Dates on the 1st that no neighbour supports, but the record itself does. */
const FIRST_IS_THE_DAY = new Set([
  // April Fools' Day, and a program code (312) for a Tuesday, which 1 April 2003 was.
  "msl-s10e312",
]);
const NEARBY_NUMBERS = 10;
const NEARBY_DAYS = 14;

/**
 * Listings that know only the month file the episode under the 1st. A 1st is taken as the day itself when two
 * sources agree on it, or when an episode numbered close by in the season aired within two weeks. It never is
 * on a weekend for the two shows that aired only on weekdays.
 */
export function monthOnlyIds(rows: GradeInput[]): Set<string> {
  const seasons = new Map<string, GradeInput[]>();
  const seasonOf = (r: GradeInput) => `${r.showSlug} ${r.season}`;
  for (const r of rows) {
    if (r.provenance === "marthastewart-tv" || r.airPrecision !== "day" || !r.airDate || r.airDate.slice(8, 10) === "01") continue;
    seasons.set(seasonOf(r), [...(seasons.get(seasonOf(r)) ?? []), r]);
  }
  const days = (a: string, b: string) => Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86_400_000;
  const out = new Set<string>();
  for (const r of rows) {
    if (r.provenance === "marthastewart-tv" || r.airPrecision !== "day" || r.airDate?.slice(8, 10) !== "01") continue;
    if (isPlaceholder(r) || (r.confidence === "confirmed" && !r.singleSource) || FIRST_IS_THE_DAY.has(r.id)) continue;
    const weekdaysOnly = r.showSlug === "martha-stewart-show" || (r.showSlug === "martha-stewart-living" && (r.season ?? 0) >= 5);
    const weekend = [0, 6].includes(new Date(Date.parse(r.airDate.slice(0, 10))).getUTCDay());
    const supported = (seasons.get(seasonOf(r)) ?? []).some(
      (x) => r.episodeNumber !== null && x.episodeNumber !== null && Math.abs(x.episodeNumber - r.episodeNumber) <= NEARBY_NUMBERS && days(x.airDate!, r.airDate!) <= NEARBY_DAYS,
    );
    if ((weekdaysOnly && weekend) || !supported) out.add(r.id);
  }
  return out;
}

/** Grades a whole table at once: year-only dates, disputed numbers and untitled numbering are cross-row facts. */
export function regradeAll(rows: GradeInput[]): { out: GradeOutput[]; disputes: string[][]; yearOnly: number; monthOnly: number } {
  const placeholder = new Map(rows.map((r) => [r.id, isPlaceholder(r)]));
  const count = <T>(key: (r: GradeInput) => T | null) => {
    const m = new Map<string, GradeInput[]>();
    for (const r of rows) {
      const k = key(r);
      if (k === null) continue;
      const s = String(k);
      m.set(s, [...(m.get(s) ?? []), r]);
    }
    return m;
  };
  const janFirst = count((r) => (r.airDate && r.airDate.slice(5, 10) === "01-01" ? `${r.showSlug} ${r.airDate.slice(0, 10)}` : null));
  // In seasons 5-9 a video's number is its program code (week and day), which cannot dispute a running episode number.
  const programCode = (r: GradeInput) => r.provenance === "marthastewart-tv" && r.season !== null && r.season >= 5 && r.season <= 9;
  const codes = count((r) => (r.season !== null && r.episodeNumber !== null && !placeholder.get(r.id) && !programCode(r) ? `${r.showSlug} ${r.season} ${r.episodeNumber}` : null));
  const untitledDays = count((r) => (placeholder.get(r.id) && r.airDate ? `${r.showSlug} ${r.airDate.slice(0, 10)}` : null));

  const yearOnlyIds = new Set([...janFirst.values()].filter((g) => g.length > 1).flat().map((r) => r.id));
  const monthOnly = new Set([...monthOnlyIds(rows)].filter((id) => !yearOnlyIds.has(id)));
  const disputes = [...codes.values()].filter((g) => g.length > 1).map((g) => g.map((r) => r.id).sort());
  const disputed = new Set(disputes.flat());
  const entry = new Map<string, { index: number; of: number }>();
  for (const group of untitledDays.values()) {
    const sorted = [...group].sort((a, b) => a.id.localeCompare(b.id));
    sorted.forEach((r, i) => entry.set(r.id, { index: i + 1, of: sorted.length }));
  }

  const out = rows.map((r) => {
    const ph = placeholder.get(r.id)!;
    const yearOnly = yearOnlyIds.has(r.id);
    const fromVideo = r.provenance === "marthastewart-tv" && !ph;
    const inferredDate = fromVideo && r.airPrecision === "day" && !yearOnly;
    return {
      id: r.id,
      grade: inferredDate ? "inferred" : gradeOf({ confidence: r.confidence, singleSource: r.singleSource, isPlaceholder: ph }),
      isPlaceholder: ph,
      synopsisGenerated: !ph && isGeneratedSynopsis(r.description),
      numberDisputed: disputed.has(r.id),
      title: ph ? untitledTitle(r.airDate, entry.get(r.id)) : ((fromVideo && programTitle(r.title)) || r.title),
      description: ph ? null : (SYNOPSES[r.id] ?? cleanSynopsis(r.description)),
      airPrecision: yearOnly ? "year" : monthOnly.has(r.id) ? "month" : r.airPrecision,
    };
  });
  return { out, disputes, yearOnly: yearOnlyIds.size, monthOnly: monthOnly.size };
}
