import { describe, expect, it } from "vitest";
import { stems, subjectName, subjectSlug } from "../../src/db/pages/subjects.js";

describe("subjects", () => {
  it.each(["1998", "Season 5", "Food Network", "VH1", "Discovery+", "daytime TV", "boardroom", "season finale", "unconfirmed"])("drops %s", (tag) => {
    expect(subjectName(tag)).toBeNull();
  });
  it("trims and lowercases", () => {
    expect(subjectName("  Gardening ")).toBe("gardening");
  });
  it("reads singular and plural as one word", () => {
    expect(stems("Cookie")).toBe(stems("cookies"));
    expect(stems("Strawberry")).toBe(stems("strawberries"));
  });
  it("makes addresses", () => {
    expect(subjectSlug("Mac & cheese")).toMatch(/^[a-z-]+$/);
  });
});
