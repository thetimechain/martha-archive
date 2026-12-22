import { describe, it, expect } from "vitest";
import { activeFilters, archiveHref, headline, matchesAll, parseArchiveQuery, snippet, words } from "../../src/db/pages/archive-params.js";
import { GRADE_LABEL } from "../../src/lib/honesty.js";

const LABELS: Record<string, string> = { "martha-bakes": "Martha Bakes", "cooking-school": "Cooking School", "pie-recipes": "Pies", "italian-cooking": "Italian cooking" };
const label = (slug: string) => LABELS[slug] ?? slug;
const names = { show: label, topic: label };

describe("archive address", () => {
  it("sorts a search by best match and a list by newest, and leaves both out of the address", () => {
    expect(parseArchiveQuery({ q: "cake" }).sort).toBe("best");
    expect(parseArchiveQuery({}).sort).toBe("date-desc");
    expect(archiveHref(parseArchiveQuery({ q: "cake" }))).toBe("/episodes?q=cake");
    expect(archiveHref(parseArchiveQuery({ q: "cake", sort: "date-desc" }))).toBe("/episodes?q=cake&sort=date-desc");
  });
  it("has no best match without a search", () => {
    expect(parseArchiveQuery({ sort: "best" }).sort).toBe("date-desc");
    expect(archiveHref(parseArchiveQuery({ q: "cake" }), { q: undefined })).toBe("/episodes");
  });
  it("starts again at page 1 when a filter changes", () => {
    const p = parseArchiveQuery({ show: "martha-bakes", page: "3" });
    expect(archiveHref(p, { page: 4 })).toBe("/episodes?show=martha-bakes&page=4");
    expect(archiveHref(p, { year: 2015 })).toBe("/episodes?show=martha-bakes&year=2015");
  });
  it("survives control characters and numbers no year could be", () => {
    const p = parseArchiveQuery({ q: "\u0000pie\u0007", year: "99999999999" });
    expect(p.q).toBe("pie");
    expect(p.year).toBeUndefined();
  });
  it("offers every active filter as a link to the list without it", () => {
    const p = parseArchiveQuery({ q: "lemon", show: "martha-bakes", season: "2", confidence: "single" });
    const chips = activeFilters(p, names, GRADE_LABEL);
    expect(chips.map((c) => c.label)).toEqual(["“lemon”", "Martha Bakes", "Season 2", `Record: ${GRADE_LABEL.single.toLowerCase()}`]);
    expect(chips[1]!.href).toBe("/episodes?q=lemon&confidence=single");
  });
});

describe("archive headline", () => {
  const h = (raw: Record<string, string | string[]>, total: number) => headline(parseArchiveQuery(raw), total, names);
  it("states the result", () => {
    expect(h({}, 2843)).toBe("All episodes");
    expect(h({ q: "cake" }, 191)).toBe("191 episodes matching “cake”");
    expect(h({ q: "cake" }, 1)).toBe("1 episode matching “cake”");
    expect(h({ q: "cake" }, 0)).toBe("No episodes matching “cake”");
    expect(h({ show: "martha-bakes", season: "2" }, 13)).toBe("13 episodes of Martha Bakes, season 2");
    expect(h({ show: ["martha-bakes", "cooking-school"], topic: ["pie-recipes", "italian-cooking"], year: "2015", q: "lemon" }, 2)).toBe(
      "2 episodes of Martha Bakes and Cooking School on pies and Italian cooking from 2015 matching “lemon”",
    );
  });
});

describe("search words", () => {
  it("drops words that describe the archive unless nothing else is left", () => {
    expect(words("Martha Stewart's pumpkin pie recipes")).toEqual(["pumpkin", "pie"]);
    expect(words("Martha Stewart")).toEqual(["martha", "stewart"]);
  });
  it("matches plurals, accents and compounds, and only at the edge of a word", () => {
    expect(matchesAll("Crème Brûlée", words("creme brulee"))).toBe(true);
    expect(matchesAll("Hors d’oeuvres", words("hors d'oeuvres"))).toBe(true);
    expect(matchesAll("Chocolate Cupcakes", words("cake"))).toBe(true);
    expect(matchesAll("Cherry Pie", words("cherries"))).toBe(true);
    expect(matchesAll("Oatmeal Toffee Cookie", words("cookies"))).toBe(true);
    expect(matchesAll("Tomato Tart", words("tomatoes"))).toBe(true);
    expect(matchesAll("Getting started", words("tart"))).toBe(false);
    expect(matchesAll("A piece of art", words("pie"))).toBe(false);
  });
  it("quotes the synopsis around the match", () => {
    expect(snippet("Martha opens the season. A lemon tart follows, with candied peel.", ["lemon"])).toBe("A lemon tart follows, with candied peel.");
    expect(snippet("Nothing here.", ["lemon"])).toBeNull();
  });
});
