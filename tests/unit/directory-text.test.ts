import { describe, expect, it } from "vitest";
import { episodeNote, playlistNote, isTentative, letterOf, matchKey, nameSlug, plainBio, segmentName, sentences, shortRole, sortKey } from "../../src/db/pages/directory-text.js";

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

describe("episode notes", () => {
  it("tells a listed guest from a name in a segment", () => {
    expect(episodeNote("Alexis' Cake", "Panna Cotta", "Alexis Stewart")).toBe("Listed as “Alexis' Cake”");
    expect(episodeNote("MSL Season 5 Episode 313V Babka with Mrs. Kostyra", "Planting Onions", "Mrs. Kostyra")).toBe("Listed as “Babka with Mrs. Kostyra”");
    expect(episodeNote("Chef; demonstrated a salad", "Salads", "Mario Batali", true)).toBe("Guest. Demonstrated a salad");
    expect(episodeNote(null, "Salads", "Mario Batali", true)).toBe("Guest");
  });
  it("prints no production code", () => {
    expect(episodeNote("MSL Season 9 Episode 051V", "Iguanas", "Marc Morrone")).toBeNull();
  });
});

describe("playlist credits", () => {
  it("name the pet segment, or else the playlist", () => {
    const list = "Petkeeping with Marc Morrone";
    expect(playlistNote(list, "- Edamame\r\n- Bird Breed - Cockatiels 101")).toBe("Listed as “Bird Breed - Cockatiels 101”");
    expect(playlistNote(list, "- Copper Bird Feeder\n- Making Pet Food Mats\n- Pet Travel GT")).toBe(`Listed under ${list}`);
    expect(playlistNote(list, null)).toBe(`Listed under ${list}`);
    expect(playlistNote("Family Favorite Recipes", "- Pet Myths")).toBe("Listed under Family Favorite Recipes");
  });
});
