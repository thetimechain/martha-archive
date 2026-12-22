// Turns a video's rundown, as marthastewart.tv lists it, into segments a page can show.
import { SHORTHAND, UNCONFIRMED_SHORTHAND } from "./shorthand.js";

export type Segment = { title: string; label: string | null };

/**
 * How an episode's video was matched, stored after the colon in episodes.mst_match_score.
 * Written by src/import/rematch.ts.
 */
export const MATCH = {
  /** Seasons 1-4: the video's code is the episode number. */
  episodeCode: "broadcast_code",
  /** Seasons 5-9: the video's week-and-day code is the air date, and the rundown names a segment of the title. */
  airDate: "air_date",
  /** The date agrees; the rundown shares nothing with the title. */
  airDateUnmatched: "air_date_unmatched",
  /** The date agrees; the video has no rundown to compare. */
  airDateNoRundown: "air_date_no_rundown",
  /** Seasons 10-11: the code agrees; the rundown has not been reviewed. */
  unreviewed: "broadcast_code_unreviewed",
  /** The record was made from the video itself. */
  ownVideo: "augmented",
} as const;

const TRUSTED: string[] = [MATCH.episodeCode, MATCH.airDate, MATCH.ownVideo];

/** True when the matched video's rundown may be shown as this episode's own. */
export function mayShowRundown(matchScore: string | null | undefined): boolean {
  return TRUSTED.includes((matchScore ?? "").split(":")[1] ?? "");
}

/** The same rule as a constant SQL condition on an `episodes` row aliased `e`; pass it through `sql.unsafe`. */
export const MAY_SHOW_RUNDOWN_SQL = `split_part(e.mst_match_score, ':', 2) IN (${TRUSTED.map((t) => `'${t}'`).join(", ")})`;

const LABELS: Record<string, string> = { ...SHORTHAND, "101": "Basics" };
const CODES = [...Object.keys(LABELS), ...Object.keys(UNCONFIRMED_SHORTHAND)].sort((a, b) => b.length - a.length).join("|");
const LEADING_CODE = new RegExp(`^(${CODES.replace("|101", "")})\\b\\s*[-–:]?\\s*(.*)$`);
const TRAILING_CODE = new RegExp(`^(.*?)(?:\\s*[-–&]|\\s+with)?\\s*\\b(${CODES})(?:\\s+(New|Semifinalist|Winner|I{1,3}|IV|\\d))?$`);
const SPELLED = /^(cookie of the week|cake of the month|tool of the week|plant of the week|good thing|field trip)s?\s*(?::|[-–]|\bto\b(?: the\b)?|(?<=week)\s)\s*(.+)$/i;
const SPELLED_LAST = /^(.+?)\s+(cookie of the week|good thing)$/i;
const PART = /[\s,(–-]*\b(?:pts?|parts?)\.?\s*(\d+)((?:\s*(?:,|&|and|to|-|–)\s*(?:pts?\.?\s*|parts?\s*)?\d+)*)\)?\.?$/i;

const HOLIDAY = "christmas|thanksgiving|halloween|easter|passover|hanukkah|valentine'?s(?: day)?|mother'?s day|father'?s day|st\\.? patrick'?s day|new year'?s(?: day| eve)?|cinco de mayo|fourth of july";
const NOT_A_SEGMENT = new RegExp(`^(?:ask martha|${HOLIDAY}|.{0,30}\\b(?:special|episode))$`, "i");

const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

type Parsed = { title: string; label: string | null; part: string | null };

function parseLine(line: string): Parsed | null {
  if (NOT_A_SEGMENT.test(line)) return null;
  const labels: string[] = [];
  let title = line;
  let part: string | null = null;
  for (;;) {
    const p = title.match(PART);
    if (p) {
      if (!p[2]) part = p[1]!;
      title = title.slice(0, p.index);
      continue;
    }
    const lead = title.match(LEADING_CODE);
    const tail = lead ? null : title.match(TRAILING_CODE);
    const words = lead || tail ? null : title.match(SPELLED);
    const last = lead || tail || words ? null : title.match(SPELLED_LAST);
    const code = lead?.[1] ?? tail?.[2] ?? words?.[1] ?? last?.[2];
    if (!code) break;
    title = (lead?.[2] ?? tail?.[1] ?? words?.[2] ?? last?.[1] ?? "").trim();
    if (tail?.[3] && tail[3] !== "New") title += ` ${tail[3]}`;
    const label = lead || tail ? LABELS[code] : code;
    if (label && !labels.includes(sentenceCase(label))) labels.push(sentenceCase(label));
  }
  const label = labels.map((l, i) => (i ? l.toLowerCase() : l)).join(", ") || null;
  if (title.length > 2) return { title, label, part };
  return label ? { title: label, label: null, part } : null;
}

/** One segment per line, in the order given; empty when the text is prose. */
export function rundownSegments(text: string | null | undefined): Segment[] {
  const lines = (text ?? "").split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
  const bulleted = lines.some((l) => /^[-–+*•●·]/.test(l));
  if (!bulleted && (lines.length < 2 || lines.some((l) => l.length > 90))) return [];

  const groups = new Map<string, Parsed & { parts: Set<string | null> }>();
  for (const line of lines) {
    const parsed = parseLine(line.replace(/^[-–+*•●·\s]+/, "").replace(/\s+/g, " ").trim());
    if (!parsed) continue;
    const key = `${parsed.title.toLowerCase()}|${parsed.label ?? ""}`;
    const group = groups.get(key);
    if (group) group.parts.add(parsed.part);
    else groups.set(key, { ...parsed, parts: new Set([parsed.part]) });
  }
  return [...groups.values()].map(({ title, label, part, parts }) => ({
    title: part && parts.size === 1 ? `${title}, part ${part}` : title,
    label,
  }));
}
