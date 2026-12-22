import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeEpisode } from "../../src/import/normalize.js";
import {
  cleanSynopsis,
  GRADE_TEXT,
  gradeOf,
  gradeText,
  isGeneratedSynopsis,
  isPersonFiledAsRecipe,
  isPlaceholder,
  programTitle,
  regradeAll,
  segments,
  subjectKey,
  untitledTitle,
  type GradeInput,
} from "../../src/lib/honesty.js";

const row = (o: Partial<GradeInput>): GradeInput => ({
  id: "x",
  showSlug: "s",
  title: "A Title",
  description: "A real synopsis.",
  confidence: "confirmed",
  singleSource: false,
  airDate: "2000-05-05",
  airPrecision: "day",
  season: 1,
  episodeNumber: 1,
  tags: [],
  ...o,
});

describe("grades", () => {
  it("gives one grade per record from confidence, single source and placeholder", () => {
    expect(gradeOf({ confidence: "confirmed", singleSource: false, isPlaceholder: false })).toBe("confirmed");
    expect(gradeOf({ confidence: "confirmed", singleSource: true, isPlaceholder: false })).toBe("single");
    expect(gradeOf({ confidence: "partial", singleSource: true, isPlaceholder: false })).toBe("partial");
    expect(gradeOf({ confidence: "confirmed", singleSource: false, isPlaceholder: true })).toBe("inferred");
  });
  it("recognizes placeholders by title or tag", () => {
    expect(isPlaceholder({ title: "Martha Stewart Show S1E3" })).toBe(true);
    expect(isPlaceholder({ title: "Season 7 Episode 100" })).toBe(true);
    expect(isPlaceholder({ title: "Pie Crust", tags: ["unconfirmed"] })).toBe(true);
    expect(isPlaceholder({ title: "Pie Crust", tags: [] })).toBe(false);
  });
});

describe("synopses", () => {
  it("withholds template synopses and strips filler sentences", () => {
    expect(isGeneratedSynopsis("A multi-segment episode covering pies; tarts.")).toBe(true);
    expect(cleanSynopsis("Martha takes the show on location to X, offering an immersive look at what makes this destination significant to food.")).toBeNull();
    expect(cleanSynopsis("Martha takes the show on a field trip to Wave Hill, giving viewers an inside look at its food culture, craft, or natural landscape.")).toBeNull();
    expect(cleanSynopsis("Season 2's competitive format pits Team Martha against Team Snoop in 'Soup Night'.")).toBeNull();
    expect(cleanSynopsis("Snoop cooks. Celebrity guests judge as both hosts bring their distinct sensibilities to the challenge, producing fun.")).toBe("Snoop cooks.");
    expect(cleanSynopsis("Martha applies her characteristic precision to household organization.")).toContain("characteristic precision");
  });
  it("lists segments only when the title has several", () => {
    expect(segments("Chocolate Chip Cookies; Hydrangeas; Oven-Dried Tomatoes")).toHaveLength(3);
    expect(segments("Balthazar")).toEqual([]);
  });
});

describe("data fixes", () => {
  it("merges near-duplicate subjects and spots people filed as recipes", () => {
    expect(subjectKey("Celebrity Guest")).toBe("celebrity");
    expect(subjectKey("Baking")).toBe("Baking");
    expect(isPersonFiledAsRecipe({ name: "Wiz Khalifa", context: "Rapper" })).toBe(true);
    expect(isPersonFiledAsRecipe("Pound Cake")).toBe(false);
  });
});

describe("regradeAll", () => {
  it("finds year-only dates, disputed numbers and numbers untitled entries sharing a date", () => {
    const { out, disputes, yearOnly } = regradeAll([
      row({ id: "a", showSlug: "mb", airDate: "2019-01-01", episodeNumber: 1 }),
      row({ id: "b", showSlug: "mb", airDate: "2019-01-01", episodeNumber: 2 }),
      row({ id: "c", showSlug: "msl", airDate: "1994-01-01", episodeNumber: 3 }),
      row({ id: "d", showSlug: "msl", season: 9, episodeNumber: 1 }),
      row({ id: "e", showSlug: "msl", season: 9, episodeNumber: 1 }),
      row({ id: "p1", showSlug: "mss", title: "Martha Stewart Show S7E1", airDate: "2012-04-27", episodeNumber: 7 }),
      row({ id: "p2", showSlug: "mss", title: "Season 7 Episode 100", airDate: "2012-04-27", episodeNumber: 7 }),
    ]);
    const by = Object.fromEntries(out.map((o) => [o.id, o]));
    expect(yearOnly).toBe(2);
    expect(by.a.airPrecision).toBe("year");
    expect(by.c.airPrecision).toBe("day");
    expect(disputes).toEqual([["d", "e"]]);
    expect(by.p1.numberDisputed).toBe(false);
    expect(by.p1.title).toBe("Untitled broadcast, April 27, 2012, entry 1 of 2");
    expect(by.p1.description).toBeNull();
    expect(by.p2.grade).toBe("inferred");
    expect(by.a.title).toBe("A Title");
    expect(by.a.description).toBe("A real synopsis.");
    expect(untitledTitle("2005-09-14")).toBe("Untitled broadcast, September 14, 2005");
  });
});

describe("records made from a video listing", () => {
  const crawl = (o: Partial<GradeInput>) =>
    row({ title: "MSL Season 9 Episode 484V", description: null, confidence: "inferred", singleSource: true, airDate: "2002-08-01", season: 9, episodeNumber: 484, provenance: "marthastewart-tv", ...o });

  it("names the program instead of repeating the tape label", () => {
    expect(programTitle("MSL Season 10 Episode 123V")).toBe("Season 10, program 123");
    expect(programTitle("MSL S9 E063V")).toBe("Season 9, program 063");
    expect(programTitle("MSL Episode 7 Episode 132V")).toBe("Season 7, program 132");
    expect(programTitle("MSL Season 9 Episode 301V Easter with Mrs. Kostyra")).toBe("Easter with Mrs. Kostyra");
    expect(programTitle("Chef Rick Bayless")).toBeNull();
    expect(programTitle("Lamb Chops")).toBeNull();
  });

  it("calls a date worked out from the code inferred, and is not a placeholder", () => {
    const [dated, undated] = regradeAll([crawl({}), crawl({ id: "y", airDate: null, airPrecision: "year" })]).out;
    expect(dated).toMatchObject({ grade: "inferred", isPlaceholder: false, title: "Season 9, program 484", airPrecision: "day" });
    expect(undated).toMatchObject({ grade: "partial", isPlaceholder: false });
  });

  it("does not read a program code as a disputed episode number", () => {
    const seed = crawl({ id: "seed", provenance: "seed", title: "Lamb Chops" });
    expect(regradeAll([crawl({}), seed]).disputes).toEqual([]);
    expect(regradeAll([crawl({ season: 10 }), { ...seed, season: 10 }]).disputes).toHaveLength(1);
  });

  it("leaves a seed record with the same title alone", () => {
    expect(regradeAll([crawl({ provenance: "seed" })]).out[0]).toMatchObject({ grade: "partial", title: "MSL Season 9 Episode 484V" });
  });
});

describe("gradeText", () => {
  it("says a placeholder has no content on record, and a dated video only an inferred date", () => {
    expect(gradeText("inferred", true)).toMatch(/title, guests and content have not been found/);
    expect(gradeText("inferred", false)).toMatch(/^The video of this program is on record/);
    expect(gradeText("inferred", false)).not.toMatch(/not been found/);
    expect(GRADE_TEXT.inferred).not.toMatch(/video|content|title/);
    expect(gradeText("single", false)).toBe(GRADE_TEXT.single);
  });
});

describe("regrading the seed files", () => {
  const load = (f: string) => JSON.parse(readFileSync(new URL(`../../data/${f}`, import.meta.url), "utf8"));
  const seen = new Map<string, GradeInput>();
  for (const raw of [...load("episodes.json").episodes, ...load("msl_s1s4.json"), ...load("msl_s5_s9.json")]) {
    const { episode: e, tags } = normalizeEpisode(raw);
    if (seen.has(e.id)) continue;
    seen.set(e.id, {
      id: e.id,
      showSlug: e.showSlug,
      title: e.title,
      description: e.description ?? null,
      confidence: e.confidence ?? "inferred",
      singleSource: e.singleSource ?? false,
      airDate: e.airDate ?? null,
      airPrecision: e.airPrecision ?? null,
      season: e.season ?? null,
      episodeNumber: e.episodeNumber ?? null,
      tags: tags.map((t) => t.tag),
      provenance: "seed",
    });
  }
  const rows = [...seen.values()];
  const first = regradeAll(rows).out;

  it("keeps the published grade counts", () => {
    const counts: Record<string, number> = {};
    for (const o of first) counts[o.grade] = (counts[o.grade] ?? 0) + 1;
    expect(counts).toEqual({ confirmed: 239, single: 794, inferred: 1107, partial: 357 });
  });

  it("gives the same result the second time", () => {
    // As regrade.ts does: titles and synopses are read from the originals, everything else from the last pass.
    const again = regradeAll(rows.map((r, i) => ({ ...r, tags: first[i]!.isPlaceholder ? r.tags.filter((t) => t === "unconfirmed") : r.tags }))).out;
    expect(again).toEqual(first);
  });
});
