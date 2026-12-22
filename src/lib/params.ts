// Validators for path and query input. Each returns null (or a bounded value) for anything the
// database could not answer, so bad input becomes a 404 instead of a failed query.

const MAX_PAGE = 100_000;

/** Postgres text cannot hold NUL. */
export function stripNul(s: string): string {
  return s.replaceAll("\0", "");
}

/** A whole number written only in digits and inside [min, max]. */
export function boundedInt(s: string | undefined, min: number, max: number): number | null {
  if (!s || !/^\d{1,10}$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

/** A page number: 1 when absent or malformed, and never past MAX_PAGE. */
export function parsePage(s: string | undefined): number {
  if (!s || !/^\d+$/.test(s)) return 1;
  return Math.min(MAX_PAGE, Math.max(1, Number(s)));
}

export function parseYear(s: string | undefined): number | null {
  return boundedInt(s, 1900, 2100);
}

/** Every id and slug in the database is lower-case letters, digits and hyphens. */
export function isSlug(s: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,127}$/.test(s);
}

/** "MM-DD" as a day that exists. February 29 is allowed; February 30 is not. */
export function parseMonthDay(s: string): { month: number; day: number } | null {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(s);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const date = new Date(Date.UTC(2000, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? { month, day } : null;
}

/** Escapes LIKE wildcards so the text matches itself. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, "\\$&");
}

/** A LIKE pattern for "contains this text". */
export function likeContains(s: string): string {
  return `%${escapeLike(s)}%`;
}
