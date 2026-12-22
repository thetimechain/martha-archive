import { describe, expect, it } from "vitest";
import { monthDaySlug, nearestDays, parseMonthDay, shiftMonthDay, todayInNewYork } from "../../src/lib/month-day.js";

describe("days of the year", () => {
  it("accepts real days only", () => {
    expect(parseMonthDay("02-29")).toEqual({ month: 2, day: 29 });
    expect(parseMonthDay("1-5")).toEqual({ month: 1, day: 5 });
    for (const bad of ["02-30", "04-31", "13-01", "00-10", "1-0", "today", "02-29x"]) expect(parseMonthDay(bad)).toBeNull();
  });
  it("steps across months and the year's end", () => {
    const step = (text: string, by: 1 | -1) => monthDaySlug(shiftMonthDay(parseMonthDay(text)!, by));
    expect(step("02-28", 1)).toBe("02-29");
    expect(step("03-01", -1)).toBe("02-29");
    expect(step("12-31", 1)).toBe("01-01");
    expect(step("01-01", -1)).toBe("12-31");
  });
  it("finds the nearest days with something on them", () => {
    const has = (slug: string) => slug === "12-20" || slug === "01-02";
    expect(nearestDays({ month: 12, day: 28 }, has).map(monthDaySlug)).toEqual(["12-20", "01-02"]);
    expect(nearestDays({ month: 12, day: 28 }, () => false)).toEqual([]);
  });
  it("keeps New York's date after midnight UTC", () => {
    expect(todayInNewYork(new Date("2026-01-01T02:00:00Z"))).toEqual({ month: 12, day: 31 });
  });
});
