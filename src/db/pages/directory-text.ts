// How names, roles and notes from the research files are matched and worded. Pure.

/** One person under two names: guest-list slug -> the entity kept. */
export const PERSON_ALIASES: Record<string, string> = {
  "martha-kostyra": "mrs-kostyra",
};

/** Shows a person co-hosts, where the guest lists do not name them. */
export const CO_HOSTS: Record<string, string> = {
  "snoop-dogg": "martha-and-snoops",
};

/** Places linked only because a person is: no episode record names the place itself. */
export const DERIVED_PLACES: Record<string, string> = {
  "parrots-of-the-world": "marc-morrone",
};

/** Duplicate rows for one place: slug -> the slug kept. */
export const PLACE_ALIASES: Record<string, string> = {
  "cake-cupcake-cafe": "cupcake-cafe",
  "field-trip-best-cellars": "best-cellars",
  "metropolitan-museum": "metropolitan-museum-of-art",
  "nanz-hardware": "nanz-custom-hardware",
  "ft-balthazar-three-tier-seafood": "balthazar-restaurant",
  "ft-bard-center-tour-of-ew-godwin": "bard-center",
  "ft-deck-the-zoo": "bronx-zoo",
  "ft-doughnuts-at-dreesens": "dreesens-donuts",
  "ft-elias-corner-pit-stop": "elias-corner",
  "ft-fresh-fish-at-milos": "estiatorio-milos",
  "ft-grilling-fish-at-milos": "estiatorio-milos",
  "ft-inside-the-russian-tea-room": "russian-tea-room",
  "ft-interview-at-bard-center": "bard-center",
  "ft-martha-in-holland-parts-1-and-2": "holland",
  "ft-rare-books-at-glen-horowitz": "glen-horowitz-bookseller",
  "ft-vermeer-exhibit-at-metropolitan-museum-of-art": "metropolitan-museum-of-art",
};

/** Role lines the sources word in a way no rule can shorten. */
export const ROLE_TEXT: Record<string, string> = {
  "david-dawn": "Gardener in the Hudson Valley",
  "guy-wolff": "Potter in Bantam, Connecticut",
  "john-d-williams-jr": "Executive director of the National Scrabble Association for 25 years",
  "keb-mo": "Blues singer and guitarist",
  "koichi-hara": "Guest on a sake-tasting segment",
  "mrs-kostyra": "Martha Stewart's mother, Martha Kostyra",
  "masa-takayama": "Chef-owner of Masa, New York City",
  "ian-ingersoll": "Master cabinetmaker in West Cornwall, Connecticut",
  "rev-run": "Founding member of Run-DMC",
  "bendheim-glass": "Architectural glass house, founded in Greenwich Village",
  "bronson-road": "Road in Fairfield County, Connecticut",
  "bronx-zoo": "Zoo in New York City",
  "city-bakery": "New York bakery founded by Maury Rubin in 1990",
  "city-bakery-nyc": "New York bakery founded by Maury Rubin in 1990",
  "costello-studio": "Leather-tooling studio",
  "cupcake-cafe": "New York bakery known for floral buttercream cakes",
  "hog-island-oyster-farm": "Oyster farm on Tomales Bay, California",
  "la-varenne": "Anne Willan's French cooking school",
  "leonards-new-england": "Antiques dealer in Seekonk, Massachusetts",
  "metropolitan-museum-of-art": "Art museum in New York City",
  "mount-auburn-cemetery": "Garden cemetery in Cambridge and Watertown, Massachusetts, consecrated in 1831",
  "newfoundland": "North Atlantic island, part of Canada's easternmost province",
  "salem-organics": "Soil company founded in New York in 1986",
  "straus-family-creamery": "Creamery in Marshall, California",
  "taku-smokeries": "Smokehouse and seafood processor",
  "the-windsor-institute": "Windsor chairmaking school in Hampton, New Hampshire",
  "vanns-spices": "Spice company in Baltimore, Maryland",
  "westminster-dog-show": "Annual dog show at Madison Square Garden",
};

/** Names misspelled at the source. */
export const PLACE_NAMES: Record<string, string> = {
  "corning-class-museum": "Corning Museum of Glass",
  "gilberties-herb-farm": "Gilbertie's Herb Farm",
  "glen-horowitz-bookseller": "Glenn Horowitz Bookseller",
  "profile-fosters-market": "Foster's Market",
  "ft-diane-wallaces-garden": "Diane Wallace's Garden",
  "ft-japanese-stroll-garden-tour": "Japanese Stroll Garden",
  "ft-kurowyckys-smoked-ham": "Kurowycky's",
  "ft-little-india-jackson-heights": "Little India, Jackson Heights",
};

/** The segment list files real places under "field trip" too; these are places. */
export const GROUP_BY_SLUG: Record<string, PlaceGroup> = {
  "ft-browne-trading-seafood": "businesses",
  "ft-chinatown": "towns",
  "ft-diane-wallaces-garden": "gardens",
  "ft-garden-valley-roses": "farms",
  "ft-japanese-stroll-garden-tour": "gardens",
  "ft-jimtown-general-store": "businesses",
  "ft-kurowyckys-smoked-ham": "businesses",
  "ft-little-india-jackson-heights": "towns",
  "ft-north-american-bear-company": "businesses",
  "ft-pasta-nostra": "businesses",
  "ft-the-monogram-shop": "businesses",
  "planning-greenhouse": "segments",
};

export type PlaceGroup = "homes" | "businesses" | "farms" | "gardens" | "museums" | "towns" | "events" | "segments" | "other";

export const PLACE_GROUPS: Record<string, PlaceGroup> = {
  residence: "homes",
  business: "businesses",
  restaurant: "businesses",
  farm: "farms",
  garden: "gardens",
  park: "gardens",
  zoo: "gardens",
  museum: "museums",
  "historic house": "museums",
  "historic-house": "museums",
  location: "towns",
  event: "events",
  organization: "events",
  "field trip": "segments",
  "field-trip": "segments",
};

const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function nameSlug(name: string): string {
  return fold(name)
    .replace(/['`’]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Two spellings with the same key are the same name. */
export function matchKey(name: string): string {
  return nameSlug(name).replace(/-/g, " ");
}

/** Sorts "The Addams Family" under A. */
export function sortKey(name: string): string {
  return matchKey(name).replace(/^the /, "");
}

export function letterOf(name: string): string {
  const first = sortKey(name).charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : "0–9";
}

/** Segment titles carry codes and part numbers after the subject: "Garlic Skinner TOW", "Party Rental Parts 1-3". */
export function segmentName(name: string): string {
  return name.replace(/,? (Pts?\.?|Parts?) \d.*$/i, "").replace(/ (GT|DYK|TOW|COM|COW|FTE?|QC)$/, "");
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Spells out the abbreviations the research files use. */
function spellOut(text: string): string {
  return text
    .replace(/\bMSL TV\b/g, "Martha Stewart Living")
    .replace(/\bMSLO\b/g, "Martha Stewart Living Omnimedia")
    .replace(/\bMSL\b/g, "Martha Stewart Living")
    .replace(/\bMSS\b/g, "The Martha Stewart Show")
    .replace(/\bNYC\b/g, "New York City")
    .replace(/\bSNL\b/g, "Saturday Night Live")
    .replace(/\bS(\d{1,2})\b/g, "season $1")
    .replace(/\bPts?\.\s*(?=\d)/g, "part ")
    .replace(/ \+ (?=[a-z])/g, " and ")
    .replace(/\b([Aa])n (?=Martha Stewart)/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the research file says a person was matched to episodes by subject, not by name. */
export function isTentative(role: string): boolean {
  return /\b(likely|plausible match|match(es)? (his|her) (style|signatures))\b/i.test(role);
}

// Sentences about how the research was done, or a guess at which segment someone was in.
const RESEARCH_NOTE =
  /\bS\d+\s?E\d+|\bSeason \d+ Ep\.|\b(E|Episode )\d+V\b|\blikely\b|\bplausibl|\balmost certainly\b|\bmatche?s? (his|her)\b|\bWikipedia credits\b|\bpresumably\b|\bdocumented\b|\bpublic record\b|^(Here|In this (segment|episode))\b|^"[^"]*" segments?\b|\bvhx\b|\bepisode guide titl|^MSL S\d/i;

const ABBREVIATION = /(?:\b(?:[A-Z]|b|d|c|Jr|Sr|St|Mt|Mr|Mrs|Dr|Co|Inc|Ltd|vs|etc|est|Ep|Pt|Pts|No|Ave|Nov|Dec|Jan|Feb|e\.g|i\.e))\.$/;

export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of text.split(/(?<=[.!?]["'”’)]?)\s+/)) {
    const last = out[out.length - 1];
    if (last !== undefined && (ABBREVIATION.test(last) || /^[a-z]/.test(piece))) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
}

/** The biography as a reader should meet it, or null when only a few words are on record. */
export function plainBio(role: string, name: string): string | null {
  const all = sentences(role);
  const kept = all.filter((s) => !RESEARCH_NOTE.test(s));
  if (kept[0] !== all[0]) return null;
  let text = spellOut(kept.join(" "));
  const lead = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} [—–-] `, "i");
  text = capital(text.replace(lead, ""));
  if (!/[.!?]["'”’)]?$/.test(text)) text += ".";
  return text.length >= 60 && !text.includes("; ") ? text : text.length >= 110 ? text : null;
}

const WHAT_THEY_DID =
  /^(also |later |here |early |frequently )?(called|joined|appear|co-appeared|returned|perform|demonstrat|discuss|helped|served|needed|visited|made|taught|sang|led|promot|received|accompanied|collaborat|contestant|finalist|runner-up|competed|worked|offered|fired|winner|won|shared|contributed|season \d|on the|attended|featured|recurring on|regular co-host|boardroom|evaluator)/i;

const CLAUSE_END =
  /;| [—–] |: [a-z]|, (?:who|whose|which|where|with|a |an |the |one of|born)|\.$|,? who\b| whose | that | (?:known|called|featured|toured|visited|at its|from the magazine's|for the) | is (?:a|an|the|one|on|home|known) /;

/** Who someone is in a few words, from every role line the sources give them. */
export function shortRole(roles: string[], name: string): string | null {
  const segment = name.match(/^\S+ \((.+)\)$/);
  if (segment) return `Named in the segment “${segment[1]}”; full name not recorded`;
  let fallback: string | null = null;
  for (const raw of roles) {
    let text = (sentences(raw)[0] ?? "").replace(/\s*\([^)]*\)/g, "").replace(/^"[^"]+" [—–-] /, "");
    if (RESEARCH_NOTE.test(text) && !/;/.test(text)) continue;
    const lead = matchLead(text, name);
    if (lead) text = text.slice(lead).replace(/^[\s,]*((Ltd|Inc)\.?,\s*)?/, "").replace(/^(is|was) ((an?|the) )?/, "").replace(/^[\s,.—–-]+/, "");
    text = text.replace(/^(Founded|Consecrated) in \d{4}(?: in [^,]+(?:, [A-Z][^,]+)*)?, (the |a |an )/, "");
    const part = text.split(/;\s*/)[0] ?? "";
    const end = part.search(CLAUSE_END);
    let clause = (end > 2 ? part.slice(0, end) : part).trim().replace(/[.,]$/, "");
    clause = clause.replace(/^(renowned|celebrated|famous|famed) (?=[a-z])/i, "");
    if (clause.length < 3 || /field-trip destination/i.test(clause) || RESEARCH_NOTE.test(clause) || NOT_A_NOTE.test(clause)) continue;
    if (clause.length > 90) {
      const cut = clause.lastIndexOf(", ", 90);
      clause = cut > 25 ? clause.slice(0, cut) : `${clause.slice(0, clause.lastIndexOf(" ", 86))}…`;
    }
    clause = capital(spellOut(clause));
    if (!WHAT_THEY_DID.test(clause)) return clause;
    fallback ??= /^(contestant|finalist|winner|featured)/i.test(clause) ? clause : null;
  }
  return fallback;
}

/** Length of an opening that only repeats the name: "Maurice Sendak (1928-2012), ", "Balthazar Bakery, NYC — ". */
function matchLead(text: string, name: string): number {
  const words = matchKey(name).split(" ").filter((w) => w !== "the");
  const dash = text.search(/ [—–] /);
  if (dash > 0 && dash < 90 && matchKey(text.slice(0, dash)).replace(/^the /, "").startsWith(words[0]!)) return dash + 3;
  if (text.toLowerCase().startsWith(name.toLowerCase())) return name.length;
  const m = text.match(/^[^,(—–]*?(?:,| (?=is |was ))/);
  if (!m) return 0;
  const lead = matchKey(m[0]).split(" ");
  return lead.length <= words.length + 3 && words.every((w) => lead.includes(w)) ? m[0].length : 0;
}

const NOT_A_NOTE = /^(also )?(appear(ed|s) (on|in) (the|this) episode|co-host|unknown)$/i;

const PET_SEGMENT = /^(ask marc|petkeeping|marc['’]s)\b|\bbreeds?\b|\bpets?\b|\b(cats?|dogs?|animals) 101\b/i;
const PET_CRAFT = /\b(bowls?|food|mats?|screen|project|bed|shortbreads?|memorabilia|painting|GT|COW)\b/i;

/** The segment of a petkeeping episode that is about animals and not a craft for them, or null when the rundown has none. */
export function petSegment(rundown: string | null | undefined): string | null {
  const line = (rundown ?? "")
    .split(/[\r\n]+/)
    .map((l) => l.replace(/^[-–+•\s]+/, "").trim())
    .find((l) => PET_SEGMENT.test(l) && !PET_CRAFT.test(l));
  return line ?? null;
}

/** For a credit that rests on a playlist named for the person: the segment when there is one, and otherwise the playlist. */
export function playlistNote(playlist: string, rundown: string | null): string {
  const segment = /^petkeeping\b/i.test(playlist) ? petSegment(rundown) : null;
  return segment ? `Listed as “${segment}”` : `Listed under ${playlist}`;
}

/** How the record credits this entry in one episode: as a listed guest, or in the words of a segment. */
export function episodeNote(context: string | null, title: string, name: string, isGuest = false): string | null {
  // A guest-list role mixes who the person is with what they did; only the second belongs here.
  if (isGuest) {
    const did = (context ?? "")
      .split(/;\s*/)
      .filter((p) => WHAT_THEY_DID.test(p) && !NOT_A_NOTE.test(p))
      .map((p) => capital(spellOut(p)))
      .join("; ");
    return shorten(did ? `Guest. ${did}` : "Guest");
  }
  if (!context || /\(NYC\)( —|$)/.test(context)) return null;
  const text = capital(
    spellOut(
      context
        .replace(/^MSL Season \d+ Episode \S+\s*/i, "")
        .replace(/^Episode \d+\s*/i, "")
        .replace(/^[-–+\s]+/, "")
        .replace(/^COOKIE OF THE WEEK:\s*/, "Cookie of the Week: ")
        .replace(/^[A-Z][A-Z ]{3,}:\s*/, "")
        .replace(/^(FTE?|FIELD TRIP)\s*[-–:]?\s+/i, "")
        .replace(/^[-–\s]+|^TO (?=[A-Z])/i, "")
        .replace(/[,\s]+(pts?\.?|parts?\b)(\s*\d.*)?$/i, "")
        .replace(/ (GT|DYK|TOW|COM|COW|FTE?|QC)$/, "")
        .trim(),
    ),
  );
  if (text.length < 4 || NOT_A_NOTE.test(text) || / signature dish$|founding director$/.test(text) || matchKey(text) === matchKey(name)) return null;
  if (matchKey(title).includes(matchKey(text))) return null;
  return /[.!?]$/.test(text) ? shorten(text) : `Listed as “${shorten(text).replace(/“|”/g, '"')}”`;
}

const shorten = (text: string) => (text.length > 140 ? `${text.slice(0, text.lastIndexOf(" ", 136))}…` : text);
