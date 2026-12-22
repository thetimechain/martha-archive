// MSL TV segment-shorthand glossary.
//
// The vhx descriptions for Martha Stewart Living episodes are riddled with
// 2-4 letter segment-shorthand acronyms (COW, GT, QC, etc.). This module:
//   1. Maps each acronym to its expansion.
//   2. Decorates plain-text passages, wrapping each acronym in an <abbr>
//      tag so browsers + screen readers show the expansion on hover/focus.

export const SHORTHAND: Record<string, string> = {
  COW: "Cookie of the Week",
  GT:  "Good Thing",
  QC:  "Quick Cuisine",
  HQC: "Holiday Quick Cuisine",
  HTC: "How To Cook (101)",
  DYK: "Did You Know",
  TOW: "Tool of the Week",
  FT:  "Field Trip",
  FTE: "Field Trip (Extended)",
  COM: "Cooking of the Month",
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
