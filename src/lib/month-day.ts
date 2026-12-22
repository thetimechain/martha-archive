import { MONTH_NAMES } from "./calendar.js";

/** A day of the year without a year, so February 29 always exists. */
export type MonthDay = { month: number; day: number };

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** "02-30" and "13-01" are not days. */
export function parseMonthDay(text: string): MonthDay | null {
  const m = text.match(/^(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= DAYS[month - 1]! ? { month, day } : null;
}

export const monthDaySlug = ({ month, day }: MonthDay) => `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
export const monthDayName = ({ month, day }: MonthDay) => `${MONTH_NAMES[month - 1]} ${day}`;

export function shiftMonthDay({ month, day }: MonthDay, by: 1 | -1): MonthDay {
  const next = day + by;
  if (next < 1) return month === 1 ? { month: 12, day: 31 } : { month: month - 1, day: DAYS[month - 2]! };
  if (next > DAYS[month - 1]!) return { month: month === 12 ? 1 : month + 1, day: 1 };
  return { month, day: next };
}

/** Today in New York, where the shows were made. The servers run in UTC. */
export function todayInNewYork(now = new Date()): MonthDay {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { month: get("month"), day: get("day") };
}

/** The closest days before and after that the predicate accepts. */
export function nearestDays(from: MonthDay, has: (slug: string) => boolean): MonthDay[] {
  const seek = (by: 1 | -1) => {
    let at = shiftMonthDay(from, by);
    for (let i = 0; i < 366; i++, at = shiftMonthDay(at, by)) if (has(monthDaySlug(at))) return at;
    return null;
  };
  const found = [seek(-1), seek(1)].filter((d): d is MonthDay => d !== null);
  return found.length === 2 && monthDaySlug(found[0]!) === monthDaySlug(found[1]!) ? [found[0]!] : found;
}
