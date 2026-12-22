import { describe, expect, it } from "vitest";
import { isTentative, letterOf, matchKey, nameSlug, plainBio, segmentName, sentences, shortRole, sortKey } from "../../src/db/pages/directory-text.js";

describe("names", () => {
  it("matches spellings that differ only in accents, marks and case", () => {
    expect(matchKey("Jacques Pépin")).toBe(matchKey("Jacques Pepin"));
    expect(matchKey("Jacques Pe\u0301pin")).toBe(matchKey("Jacques Pépin"));
    expect(nameSlug("Russ & Daughters")).toBe("russ-and-daughters");
    expect(nameSlug("Rao's")).toBe("raos");
  });
  it("files names under a letter, ignoring the article", () => {
    expect(sortKey("The Addams Family")).toBe("addams family");
    expect(letterOf("The Addams Family")).toBe("A");
    expect(letterOf("Émilie")).toBe("E");
    expect(letterOf("50 Cent")).toBe("0–9");
  });
  it("drops part numbers and codes from segment titles", () => {
    expect(segmentName("Party Rental Parts 1-3")).toBe("Party Rental");
    expect(segmentName("Garlic Skinner TOW")).toBe("Garlic Skinner");
  });
});

describe("roles and biographies", () => {
  it("does not split sentences at abbreviations", () => {
    expect(sentences("A shop in Mt. Kisco. It opened in 1990.")).toHaveLength(2);
  });
  it("never turns a hedged note into a fact", () => {
    const hedged = "Almost certainly Atlantic Art Glass, a studio in Maine. Perrin's blown glass is sold there.";
    expect(shortRole([hedged], "Atlantic Art")).toBeNull();
    expect(plainBio(hedged, "Atlantic Art")).toBeNull();
    expect(isTentative("Chef, a plausible match for the segment")).toBe(true);
    expect(isTentative("Chef and author")).toBe(false);
  });
});
