import { describe, expect, it } from "vitest";
import {
  airCode,
  codeDate,
  moveLinks,
  namedCredit,
  planMatches,
  planRecords,
  playlistCredits,
  resolveEntities,
  titleHits,
  tokens,
  videoCode,
  type Entity,
  type EpisodeRow,
  type Link,
  type Video,
} from "../../src/import/rematch.js";
import { MERGED_PLACES, REMOVED_PEOPLE, REMOVED_PLACES } from "../../src/lib/merged-entities.js";
import { MERGED_EPISODES } from "../../src/lib/merged-episodes.js";

const episode = (o: Partial<EpisodeRow>): EpisodeRow => ({
  id: "msl-s07e001",
  provenance: "seed",
  season: 7,
  episode_number: 1,
  title: "Nanz Custom Hardware; Apple Strudel",
  air_date: "2000-02-23",
  air_precision: "day",
  mst_vhx_id: null,
  ...o,
});
const video = (vhx_id: number, code: string, rundown: string | null = null): Video => ({
  vhx_id,
  title: `MSL Season ${code[0]} Episode ${code.slice(1)}V`,
  slug: `msl${code}v`,
  rundown,
});

describe("video codes", () => {
  it("reads the title, then the address", () => {
    expect(videoCode("MSL Season 7 Episode 253V", null)).toEqual({ season: 7, code: 253 });
    expect(videoCode("MSL S9 E373V Twig Peg Rack", null)).toEqual({ season: 9, code: 373 });
    expect(videoCode("MSL Episode 7 Episode 132V", "msl7132v")).toEqual({ season: 7, code: 132 });
    expect(videoCode(null, "msl10123v-hi-res")).toEqual({ season: 10, code: 123 });
    expect(videoCode("The Fish Show", "msl-s10-e062v")).toEqual({ season: 10, code: 62 });
    expect(videoCode("Martha Stewart Presents: Grilling Secrets", "sp0091v")).toBeNull();
  });

  it("takes 253 as week 25, Wednesday, not episode 253", () => {
    expect(airCode(7, "2000-02-23", "day")).toBe(253);
    expect(airCode(5, "1997-09-08", "day")).toBe(11);
    expect(airCode(6, "1998-09-08", "day")).toBe(12);
    expect(airCode(8, "2000-09-05", "day")).toBe(12);
    expect(airCode(9, "2001-09-03", "day")).toBe(11);
  });

  it("gives no code for weekends, early dates, inexact dates and other seasons", () => {
    expect(airCode(7, "2000-07-01", "day")).toBeNull();
    expect(airCode(7, "1999-09-03", "day")).toBeNull();
    expect(airCode(7, "2000-02-23", "year")).toBeNull();
    expect(airCode(4, "1996-09-16", "day")).toBeNull();
    expect(airCode(7, null, "day")).toBeNull();
  });

  it("turns a code back into the same date", () => {
    for (const [season, date] of [[5, "1998-08-07"], [7, "2000-02-23"], [9, "2002-07-31"]] as const) {
      expect(codeDate({ season, code: airCode(season, date, "day")! })).toBe(date);
    }
    expect(codeDate({ season: 9, code: 487 })).toBeNull();
    expect(codeDate({ season: 10, code: 123 })).toBeNull();
  });
});

describe("title against rundown", () => {
  it("counts title segments a rundown line names", () => {
    expect(titleHits("Pumpkin Pies; Brandy Snap Cups; Pear-Cranberry Crisp", "- Pumpkin Pie\r\n- Brandy Snap Cups COW\r\n- HQC - Pear Cranberry Crisp")).toEqual({ hits: 3, of: 3 });
    expect(titleHits("Matzoh Ball Soup 101", "- Easter Special")).toEqual({ hits: 0, of: 1 });
    expect(titleHits("Anything", null).hits).toBe(0);
  });
  it("ignores codes and common words", () => {
    expect([...tokens("How to Make Cherries GT Pt. 1")]).toEqual(["cherry"]);
  });
});

describe("planMatches", () => {
  it("replaces a video matched by number with the one for the air date", () => {
    const plan = planMatches([episode({ episode_number: 146, mst_vhx_id: 1 })], [video(1, "7146", "- Tulips"), video(2, "7253", "- Nanz Hardware\n- Apple Strudel")]);
    expect(plan.matches.get("msl-s07e001")).toEqual({ vhxId: 2, score: "1.000:air_date" });
  });

  it("records why a rundown may not be shown", () => {
    const only = (rundown: string | null) => planMatches([episode({})], [video(2, "7253", rundown)]).matches.get("msl-s07e001")!.score;
    expect(only("- Wedding Special")).toBe("0.000:air_date_unmatched");
    expect(only(null)).toBe("0.000:air_date_no_rundown");
  });

  it("clears the video when no programme has that date, or the date is not usable", () => {
    const plan = planMatches([episode({ mst_vhx_id: 1 }), episode({ id: "sat", air_date: "2000-07-01", mst_vhx_id: 3 })], [video(1, "7146"), video(3, "7300")]);
    expect(plan.matches.size).toBe(0);
    expect(plan.counts).toMatchObject({ noVideo: 1, undated: 1 });
  });

  it("gives a date claimed twice to the episode its rundown names", () => {
    const rundown = "- How to Pack for Holiday Travel\n- HQC - Very Best Chicken Soup";
    const rows = [
      episode({ id: "msl-s05e065", season: 5, air_date: "1997-11-21", title: "Packing for Holiday Traveling; Very Best Chicken Soup" }),
      episode({ id: "msl-s05e064b", season: 5, air_date: "1997-11-21", title: "Thanksgiving Table Setting" }),
    ];
    for (const order of [rows, [...rows].reverse()]) {
      const plan = planMatches(order, [video(9, "5115", rundown)]);
      expect([...plan.matches.keys()]).toEqual(["msl-s05e065"]);
      expect(plan.counts.lostToSameDate).toBe(1);
    }
  });

  it("takes the better rundown when one date has two videos", () => {
    const e = episode({ air_date: "2000-06-27", title: "Ceviche 101; Yucca Do Nursery; Peckerwood Gardens" });
    const plan = planMatches([e], [video(1, "7432", "- Ceviche"), video(2, "7432", "- Ceviche 101\n- Yucca Do Nursery\n- Peckerwood Gardens")]);
    expect(plan.matches.get(e.id)!.vhxId).toBe(2);
  });

  it("matches seasons 1-4 and 10-11 by episode number, and does not trust the later rundowns", () => {
    const plan = planMatches(
      [episode({ id: "a", season: 2, episode_number: 13 }), episode({ id: "b", season: 10, episode_number: 62 })],
      [{ ...video(1, "2013"), title: "MSL Season 2 Episode 13V" }, { ...video(2, "7000"), title: "MSL Season 10 Episode 062V" }],
    );
    expect(plan.matches.get("a")!.score).toBe("1.000:broadcast_code");
    expect(plan.matches.get("b")!.score).toBe("1.000:broadcast_code_unreviewed");
  });

  it("merges a video record into the episode of its date and keeps the others", () => {
    const crawl = (id: string, vhx: number) => episode({ id, provenance: "marthastewart-tv", air_date: null, mst_vhx_id: vhx });
    const plan = planMatches([episode({}), crawl("mst-msl7253v", 2), crawl("mst-msl7254v", 3)], [video(2, "7253"), video(3, "7254")]);
    expect([...plan.merged]).toEqual([["mst-msl7253v", "msl-s07e001"]]);
    expect(plan.matches.get("mst-msl7254v")).toEqual({ vhxId: 3, score: "1.000:augmented" });
  });

  it("plans the same thing from its own result", () => {
    const rows = [episode({ mst_vhx_id: 1 }), episode({ id: "msl-s07e002", air_date: "2000-02-24", mst_vhx_id: 2 })];
    const videos = [video(1, "7146"), video(2, "7253", "- Apple Strudel"), video(3, "7254")];
    const first = planMatches(rows, videos);
    const second = planMatches(rows.map((e) => ({ ...e, mst_vhx_id: first.matches.get(e.id)?.vhxId ?? null })), videos);
    expect([...second.matches]).toEqual([...first.matches]);
  });
});

describe("planRecords", () => {
  const programme = (id: number, code: string, o: Partial<Video> = {}): Video => ({ ...video(id, code), duration_seconds: 2500, ...o });

  it("adds one record per programme no episode owns", () => {
    const videos = [
      programme(1, "7253"),
      programme(2, "7253"), // a second upload of an owned programme
      programme(3, "7063"),
      programme(4, "7063"),
      programme(5, "9301", { title: "MSL Season 9 Episode 301V Easter with Mrs. Kostyra" }),
      programme(6, "7064", { duration_seconds: 240 }),
      programme(7, "7065", { title: "How to Make a Quilt", slug: "yoyoquilt" }),
    ];
    const plan = { matches: new Map([["msl-s07e001", { vhxId: 1, score: "1.000:air_date" }]]) };
    const added = planRecords(plan, videos);
    expect(added.map((r) => [r.id, r.mst_vhx_id, r.episode_number])).toEqual([
      ["mst-msl7063v", 3, 63],
      ["mst-msl9301v", 5, 301],
    ]);
    for (const r of added) plan.matches.set(r.id, { vhxId: r.mst_vhx_id!, score: "1.000:augmented" });
    expect(planRecords(plan, videos)).toEqual([]);
  });

  it("does not reuse the id of a merged record", () => {
    const ids = planRecords({ matches: new Map() }, [programme(3, "7063"), programme(5, "9301")]).map((r) => r.id);
    for (const id of ids) expect(MERGED_EPISODES[id]).toBeUndefined();
  });
});

describe("people and places", () => {
  const entity = (slug: string, o: Partial<Entity> = {}): Entity => ({ slug, name: slug, entity_type: "place", role: null, ...o });

  it("drops invented names and segment titles, and merges duplicates", () => {
    const map = resolveEntities([
      entity("gail-origami", { entity_type: "person" }),
      entity("sean-conway", { entity_type: "person" }),
      entity("ft-burgers"),
      entity("ft-chinatown"),
      entity("city-bakery"),
      entity("city-bakery-nyc", { role: "City Bakery, NYC" }),
      entity("nanz-hardware"),
      entity("jacques-pepin", { entity_type: "person", name: "Jacques Pépin", role: "Chef" }),
      entity("jacques-p-pin", { entity_type: "person", name: "Jacques Pepin" }),
    ]);
    expect(Object.fromEntries(map)).toEqual({
      "gail-origami": null,
      "sean-conway": null,
      "ft-burgers": null,
      "ft-chinatown": "ft-chinatown",
      "city-bakery": "city-bakery-nyc",
      "city-bakery-nyc": "city-bakery-nyc",
      "nanz-hardware": "nanz-hardware", // its target is not in the table
      "jacques-pepin": "jacques-pepin",
      "jacques-p-pin": "jacques-pepin",
    });
  });

  it("moves a credit with its video, once per episode", () => {
    const link = (o: Partial<Link>): Link => ({ episode_id: "old", entity_slug: "city-bakery", source: "curated", context: "City Bakery", ...o });
    const plan = { matches: new Map([["new", { vhxId: 1, score: "1.000:air_date" }], ["bare", { vhxId: 2, score: "0.000:air_date_unmatched" }]]) };
    const entities = new Map([["city-bakery", "city-bakery-nyc"], ["city-bakery-nyc", "city-bakery-nyc"], ["parrots-of-the-world", "parrots-of-the-world"], ["ft-burgers", null]]);
    const videos = new Map([["old", 1], ["other", 2], ["gone", 3]]);
    const links = [
      link({}),
      link({ entity_slug: "city-bakery-nyc" }),
      link({ episode_id: "other" }),
      link({ episode_id: "gone" }),
      link({ entity_slug: "ft-burgers" }),
    ];
    const moved = moveLinks(links, videos, plan, entities);
    expect(moved).toEqual([
      link({ episode_id: "new", entity_slug: "city-bakery-nyc" }),
      link({ episode_id: "bare", entity_slug: "city-bakery-nyc" }), // the date identifies the video, whatever its rundown says
    ]);
    expect(moveLinks(moved, new Map([["new", 1], ["bare", 2]]), plan, entities)).toEqual(moved);
  });
});

describe("namedCredit", () => {
  const credit = (entity_slug: string, source = "collection:a-playlist"): Link => ({ episode_id: "e", entity_slug, source, context: "MSL Season 7 Episode 052V" });
  const listing = { title: "MSL Season 7 Episode 052V", rundown: "- Omelets\n- Bird Breed - Finches", episodeTitle: "Omelets" };

  it("leaves a credit that only a playlist gives to playlistCredits", () => {
    expect(namedCredit(credit("marc-morrone"), listing)).toBeNull();
    expect(namedCredit(credit("marc-morrone", "playlist-named"), listing)).toBeNull();
    expect(namedCredit(credit("parrots-of-the-world"), { ...listing, title: "Parrots of the World" })).toBeNull();
  });
  it("keeps it, and says where the name is, when the video or the episode names the person", () => {
    expect(namedCredit(credit("marc-morrone"), { ...listing, rundown: "- Omelets\n- Ask Marc - Dogs I " })).toMatchObject({ source: "rundown", context: "- Ask Marc - Dogs I" });
    const title = "MSL Season 5 Episode 313V Babka with Mrs. Kostyra";
    expect(namedCredit(credit("mrs-kostyra"), { ...listing, title })).toMatchObject({ source: "video-title", context: title });
    expect(namedCredit(credit("mrs-kostyra"), { ...listing, episodeTitle: "Treats With Mrs Kostyra: Lardy Cake" })).toMatchObject({ source: "episode-title" });
  });
  it("leaves every other kind of credit alone", () => {
    const l = credit("marc-morrone", "llm-segment");
    expect(namedCredit(l, listing)).toBe(l);
  });
});

describe("playlistCredits", () => {
  const plan = { matches: new Map([["a", 1], ["b", 2], ["martha-stewart-living-s01e24", 3]].map(([id, vhxId]) => [id as string, { vhxId: vhxId as number, score: "1.000:air_date" }])) };
  const his = "Petkeeping with Marc Morrone";
  const people = new Set(["marc-morrone", "mrs-kostyra", "parrots-of-the-world"]);
  const run = (items: [string, number][], credits: Link[] = []) => playlistCredits(items.map(([playlist, vhx_id]) => ({ playlist, vhx_id })), plan, people, credits);

  it("credits the person a playlist is named for, and says so", () => {
    expect(run([[his, 1], ['"Big Martha" Kostyra\'s Family Favorite Recipes', 2]])).toEqual([
      { episode_id: "a", entity_slug: "marc-morrone", source: "playlist-named", context: his },
      { episode_id: "b", entity_slug: "mrs-kostyra", source: "playlist-named", context: '"Big Martha" Kostyra\'s Family Favorite Recipes' },
    ]);
  });
  it("credits nobody from a playlist that names nobody, nor for a video with no episode", () => {
    expect(run([["Creature Comforts: Learn How to Keep Your Furry Family Happy and Safe", 1], [his, 99]])).toEqual([]);
  });
  it("adds nothing where a credit already says more, and lists an episode once", () => {
    const said: Link = { episode_id: "a", entity_slug: "marc-morrone", source: "rundown", context: "- Ask Marc - Dogs I" };
    expect(run([[his, 1], [his, 2], [his, 2]], [said]).map((l) => l.episode_id)).toEqual(["b"]);
  });
  it("leaves out the 1994 episode that predates Marc Morrone", () => {
    expect(run([[his, 3]])).toEqual([]);
  });
});

describe("redirects", () => {
  it("send each old place or person to one address that is still there", () => {
    for (const [from, to] of Object.entries(MERGED_PLACES)) {
      expect(MERGED_PLACES[to]).toBeUndefined();
      expect(REMOVED_PLACES.has(from) || REMOVED_PLACES.has(to)).toBe(false);
    }
    expect(REMOVED_PLACES.size).toBe(102);
    expect(REMOVED_PEOPLE.size).toBe(5);
  });

  it("send 50 removed records to episodes that were not removed", () => {
    expect(Object.keys(MERGED_EPISODES)).toHaveLength(50);
    for (const [from, to] of Object.entries(MERGED_EPISODES)) {
      expect(from).toMatch(/^mst-msl\d+v$/);
      expect(MERGED_EPISODES[to]).toBeUndefined();
    }
  });
});
