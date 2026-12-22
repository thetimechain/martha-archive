// MSL TV segment-shorthand glossary.
//
// The vhx descriptions for Martha Stewart Living episodes are riddled with
// 2-4 letter segment-shorthand acronyms (COW, GT, QC, etc.). This module:
//   1. Maps each acronym to its expansion.
//   2. Decorates plain-text passages, wrapping each acronym in an <abbr>
//      tag so browsers + screen readers show the expansion on hover/focus.

// A code is listed only when the archive itself spells it out, or when every line that
// carries it fits a standard abbreviation. Evidence: marthastewart.tv rundowns against
// the seed titles of the same air date.
export const SHORTHAND: Record<string, string> = {
  COW: "Cookie of the Week", // "Chocolate Chestnut COW" is titled "Chocolate Chestnut Cookie of the Week"
  GT:  "Good Thing", // also written "GOOD THING: …"
  DYK: "Did You Know", // never spelled out; all 29 lines are facts ("Bulbs Need Light DYK")
  TOW: "Tool of the Week", // also written "TOOL OF THE WEEK: …"
  FT:  "Field Trip", // also written "FIELD TRIP: …"
  COM: "Cake of the Month", // "Chocolate Hazelnut COM" is titled "Cake of the Month: Chocolate Hazelnut"
};

/** Codes whose meaning the archive never states. Shown without a label. */
export const UNCONFIRMED_SHORTHAND: Record<string, string> = {
  QC:  "On 34 dinner recipes; possibly Quick Cook or Quick Cuisine.",
  HQC: "On 11 lighter recipes in every season of the year, so not Holiday; \"HQC - Side Dishes\" is titled \"Healthy Side Dishes\".",
  HTC: "On 14 basic cooking lessons, season 8 only; possibly How to Cook.",
  FTE: "On two recipes, so not an extended Field Trip.",
  WOD: "On \"Pain D'epice\" and \"Turgid\"; possibly Word of the Day.",
};

// HTML-escape a string for safe embedding.
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ACRONYMS = Object.keys(SHORTHAND);
// Order longer codes first so HQC matches before HC, FTE before FT.
ACRONYMS.sort((a, b) => b.length - a.length);

// Match a shorthand only when:
//   - it's preceded by a word boundary,
//   - it's followed by end-of-string OR by punctuation/whitespace,
// to avoid false positives like "cow", "Microsoft", "got".
const SHORTHAND_RE = new RegExp(
  `\\b(${ACRONYMS.join("|")})\\b(?=$|[\\s,.;:·—–\\-(){}\\[\\]]|\\&)`,
  "g",
);

/**
 * Wrap each known shorthand acronym in an <abbr title="…"> element.
 *
 * `text` is raw, untrusted text and is always HTML-escaped first, so the result
 * is safe for `dangerouslySetInnerHTML`. Decorate each field once: a second pass
 * escapes the first pass's markup.
 */
export function decorateShorthand(text: string): string {
  if (!text) return "";
  const escaped = escapeHtml(text);
  return escaped.replace(SHORTHAND_RE, (m) => {
    const expansion = SHORTHAND[m] ?? "";
    if (!expansion) return m;
    return `<abbr class="shorthand" title="${escapeHtml(expansion)}">${m}</abbr>`;
  });
}

/** Convenience wrapper for Hono JSX: `dangerouslySetInnerHTML={decorateShorthandSafe(s)}`. */
export function decorateShorthandSafe(text: string | null | undefined): { __html: string } {
  return { __html: decorateShorthand(text ?? "") };
}
