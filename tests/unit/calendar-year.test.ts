import { describe, expect, it, vi } from "vitest";

// The module opens its client on import; nothing here connects.
vi.hoisted(() => { process.env.DATABASE_URL ??= process.env.DATABASE_URL_UNPOOLED ??= "postgres://nobody@127.0.0.1:1/none"; });
const { arrangeYear } = await import("../../src/db/pages/calendar.js");

const row = (id: string, precision: string, date: string | null, more = {}) => ({
  id, title: id, show_slug: "from-marthas-kitchen", show_name: "From Martha's Kitchen", air_date: date, air_year: 2003, air_precision: precision, photo_url: null, grade: "single", is_placeholder: false, ...more,
});

describe("arrangeYear", () => {
  it("never puts a month-only date on a day", () => {
    const y = arrangeYear([
      row("known", "day", "2003-05-06"),
      row("month", "month", "2003-05-01"),
      row("year", "year", "2003-01-01"),
      row("blank", "day", "2003-05-07", { is_placeholder: true }),
    ]);
    expect([...y.days.keys()]).toEqual(["2003-05-06"]);
    expect(y.monthOnly.get(5)?.map((e) => e.id)).toEqual(["month"]);
    expect(y.undated.map((e) => e.id)).toEqual(["year"]);
    expect([...y.untitled]).toEqual(["2003-05-07"]);
    expect(y.shows[0]?.episodes).toBe(3);
  });
});
