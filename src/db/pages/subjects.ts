// The subject index: topics, themes and tags from the records, folded into one vocabulary. Pure.
import { fold } from "./archive-params.js";

/** Networks, seasons, formats and notes to self that were filed as tags. */
const NOT_SUBJECTS = new Set(
  `food network|roku|the roku channel|hallmark channel|hallmark|vh1|nbc|cbs|pbs|hgtv|discovery+|lifetime|peacock|mslo
  daytime tv|boardroom|season finale|season premiere|series finale|unconfirmed|milestone|compilation|rematch|media|comedy|humor|entertainment
  lifestyle|celebration|regional|local|food|technique|techniques|baking technique|weeknight|pantry|show-stopping desserts|showstopper|adventurous cooking|unusual cuts
  classics|recipes|seasonal|chef|cream|celebrations|business|family|farm life|history|restaurants|retail|teaching|fried|frozen|decorative|light meals|healthy|politics|festive`
    .split(/\||\n/)
    .map((s) => s.trim()),
);

/** Different words for one subject, by the wording kept. */
const SAME: Record<string, string> = {
  "garden-to-table": "gardening",
  "culinary fundamentals": "cooking",
  "everyday cooking": "cooking",
  "weeknight cooking": "cooking",
  "everyday baking": "baking",
  "baking fundamentals": "baking",
  "bread baking": "bread",
  "home improvement": "home",
  "everyday entertaining": "entertaining",
  "holiday entertaining": "holidays",
  "holiday special": "holidays",
  "wedding special": "weddings",
  celebrity: "celebrity guests",
  "celebrity guest": "celebrity guests",
  "celebrity chef": "celebrity guests",
  international: "international cooking",
  "french technique": "french",
  "italian technique": "italian",
  "table setting": "table settings",
};

/** Lower case, trimmed, spelled one way; null when the word is not a subject. */
export function subjectName(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (s.length < 3 || NOT_SUBJECTS.has(s) || /^(19|20)\d\d\b/.test(s) || /^s(eason )?\d/.test(s)) return null;
  return SAME[s] ?? s;
}

function stem(w: string): string {
  if (w.length < 4) return w === "pie" ? "py" : w;
  if (/[^aeiou]ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (/[^aeiou]ie$/.test(w)) return `${w.slice(0, -2)}y`;
  if (/(ch|sh|x|ss|to)es$/.test(w)) return w.slice(0, -2);
  return w.endsWith("s") && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w;
}

/** Words in a comparable form, so that "Cookies" and "cookie" match and "tart" never finds "start". */
export function stems(text: string): string {
  return fold(text)
    .replace(/'s\b/g, "")
    .replace(/'/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(stem)
    .join(" ");
}

export function subjectSlug(name: string): string {
  return fold(name).replace(/'/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
