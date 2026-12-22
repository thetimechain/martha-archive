import { describe, expect, it } from "vitest";
import { boundedInt, isSlug, likeContains, parseMonthDay, parsePage, parseYear } from "../../src/lib/params.js";

describe("path and query validators", () => {
  it("bounds integers and refuses anything but digits", () => {
    expect(boundedInt("12", 0, 20)).toBe(12);
    for (const s of ["21", "-1", "1e3", "12abc", "", "99999999999999999999", undefined]) expect(boundedInt(s, 0, 20)).toBeNull();
  });
  it("reads a page, defaulting to 1 and stopping at a page the database can offset to", () => {
    expect(["3", "0", "-5", "abc", undefined].map(parsePage)).toEqual([3, 1, 1, 1, 1]);
    expect(parsePage("9".repeat(40))).toBe(100_000);
  });
  it("reads whole years only", () => {
    expect(parseYear("2006")).toBe(2006);
    for (const s of ["2006abc", "99999999999", "0"]) expect(parseYear(s)).toBeNull();
  });
  it("reads only days that exist", () => {
    expect(parseMonthDay("02-29")).toEqual({ month: 2, day: 29 });
    expect(parseMonthDay("9-1")).toEqual({ month: 9, day: 1 });
    for (const s of ["02-30", "04-31", "13-01", "00-10", "1-0", "x"]) expect(parseMonthDay(s)).toBeNull();
  });
  it("accepts slugs and refuses NUL, spaces and wildcards", () => {
    expect(isSlug("mss-s01e003")).toBe(true);
    for (const s of ["\0", "a b", "%", "", "../x", "a".repeat(200)]) expect(isSlug(s)).toBe(false);
  });
  it("escapes every LIKE wildcard", () => {
    expect(likeContains("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });
});
