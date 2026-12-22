import { describe, expect, it } from "vitest";
import { MATCH, MAY_SHOW_RUNDOWN_SQL, mayShowRundown, rundownSegments } from "../../src/lib/rundown.js";
import { SHORTHAND, UNCONFIRMED_SHORTHAND } from "../../src/lib/shorthand.js";

const one = (line: string) => rundownSegments(`- ${line}`);

describe("rundownSegments", () => {
  it("strips bullets and carriage returns and keeps the wording", () => {
    expect(rundownSegments("-Tomato Confit \r\n+ Fish Emulsion\r\n• cutting onions")).toEqual([
      { title: "Tomato Confit", label: null },
      { title: "Fish Emulsion", label: null },
      { title: "cutting onions", label: null },
    ]);
  });

  it("moves a code into the label", () => {
    expect(one("FT - Curtains")).toEqual([{ title: "Curtains", label: "Field trip" }]);
    expect(one("-FT Urban archaeology")).toEqual([{ title: "Urban archaeology", label: "Field trip" }]);
    expect(one("Brandy Snap Cups COW")).toEqual([{ title: "Brandy Snap Cups", label: "Cookie of the week" }]);
    expect(one("Bagna Cauda & TOW")).toEqual([{ title: "Bagna Cauda", label: "Tool of the week" }]);
    expect(one("Herbarium DYK New")).toEqual([{ title: "Herbarium", label: "Did you know" }]);
    expect(one("Macaroon COW II")).toEqual([{ title: "Macaroon II", label: "Cookie of the week" }]);
    expect(one("Pie Crust 101")).toEqual([{ title: "Pie Crust", label: "Basics" }]);
    expect(one("FT-Save a Ribbon GT")).toEqual([{ title: "Save a Ribbon", label: "Field trip, good thing" }]);
  });

  it("reads the same terms spelled out", () => {
    expect(one("GOOD THING: Mending Kit")).toEqual([{ title: "Mending Kit", label: "Good thing" }]);
    expect(one("Field Trip to Alaska and the Yukon")).toEqual([{ title: "Alaska and the Yukon", label: "Field trip" }]);
    expect(one("Plant of the Week - Ivy")).toEqual([{ title: "Ivy", label: "Plant of the week" }]);
  });

  it("removes a code of unknown meaning without giving it a label", () => {
    expect(one("HQC - Grits")).toEqual([{ title: "Grits", label: null }]);
    expect(one("Turgid WOD")).toEqual([{ title: "Turgid", label: null }]);
  });

  it("merges numbered parts", () => {
    expect(rundownSegments("- Pillows 101 Pt.1 \n- Pillows 101 Pt.2")).toEqual([{ title: "Pillows", label: "Basics" }]);
    expect(one("Cat Show Part 1 and 2")).toEqual([{ title: "Cat Show", label: null }]);
    expect(one("Potatoes Pt. 1 and Pt. 2")).toEqual([{ title: "Potatoes", label: null }]);
    expect(one("Office in a Closet Pts. 1-4")).toEqual([{ title: "Office in a Closet", label: null }]);
    expect(one("Baked Beans Part 2")).toEqual([{ title: "Baked Beans, part 2", label: null }]);
  });

  it("drops lines that name no segment", () => {
    expect(rundownSegments("- Ask Martha\n- Thanksgiving\n- Wedding Special\n- Puerto Rico Episode\n- Ask Martha from Kids")).toEqual([
      { title: "Ask Martha from Kids", label: null },
    ]);
  });

  it("finds no segments in prose or nothing", () => {
    expect(rundownSegments("Martha makes this maple-flavored granola, packed up in festive jars, to give as gifts.")).toEqual([]);
    expect(rundownSegments(null)).toEqual([]);
  });
});

describe("which rundowns may be shown", () => {
  it("trusts an agreed code or a date the title confirms", () => {
    const shown = Object.values(MATCH).filter((m) => mayShowRundown(`0.500:${m}`));
    expect(shown).toEqual([MATCH.episodeCode, MATCH.airDate, MATCH.ownVideo]);
    for (const old of ["1.000:title_overlap_unique", "1.000:title_cross_season", "", null]) expect(mayShowRundown(old)).toBe(false);
  });
  it("says the same in SQL", () => {
    expect(MAY_SHOW_RUNDOWN_SQL).toBe("split_part(e.mst_match_score, ':', 2) IN ('broadcast_code', 'air_date', 'augmented')");
  });
});

describe("glossary", () => {
  it("lists no code as both known and unconfirmed", () => {
    expect(Object.keys(SHORTHAND).filter((c) => c in UNCONFIRMED_SHORTHAND)).toEqual([]);
    expect(SHORTHAND.COM).toBe("Cake of the Month");
  });
});
