// Text written by hand from facts already in the record. Regrade puts it in the database, so an import or a rematch keeps it.

/** Episode id -> synopsis. The original stays in source_description. */
export const SYNOPSES: Readonly<Record<string, string>> = {
  "msl-s10e341": "A segment of about 12 minutes on healthy living. Martha gives practical advice on health, exercise and everyday wellbeing.",
  "msl-s11e024": "A Thanksgiving compilation of about 40 minutes, with turkey and holiday table segments from the program.",
  "msl-s11e071": "A Halloween episode of about 39 minutes, with seasonal crafts, costumes and decorating.",
};

/** Person -> biography. */
export const BIOGRAPHIES: Readonly<Record<string, string>> = {
  "marc-morrone":
    "Pet expert, born in the Bronx in 1960. He founded the Parrots of the World pet shop in Rockville Centre, New York, with Nick Guerra in 1978. On Martha Stewart Living he talked about dogs, cats, birds, rabbits and reptiles, and answered questions in the segment Ask Marc. He was later the host of Petkeeping with Marc Morrone, and appeared on The Martha Stewart Show. His memoir, A Man for All Species, was published in 2010.",
  "mrs-kostyra":
    "Martha Stewart's mother, Martha Kostyra, called Big Martha in the family. She was born in Buffalo, New York, in 1914, and died in 2007. On Martha Stewart Living she cooked family recipes with her daughter, among them pierogi, babka, chrusciki, stuffed cabbage and meatloaf. The program marked her birthday with an episode, and she was a guest on The Martha Stewart Show.",
};

/** Misspellings in the video listings: [as listed, as meant]. */
export const LISTING_TYPOS: readonly (readonly [string, string])[] = [["Corning Class", "Corning Glass"]];
