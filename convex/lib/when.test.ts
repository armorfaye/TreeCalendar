import { describe, expect, test } from "vitest";
import { toZonedIso } from "./time";
import { NOW_AHEAD, endOf, fitsNow, localMidnight, overlaps, windowFor, windowForDates } from "./when";

const PT = "America/Los_Angeles";
const at = (iso: string) => Date.parse(iso);
const local = (ms: number) => toZonedIso(ms, PT);

describe("windowFor (Pacific time)", () => {
  const friNoon = at("2026-11-20T12:00:00-08:00");

  test("now is the next two hours, and skips all-day and very long listings", () => {
    const now = Date.parse("2026-11-20T15:10:00-08:00");
    expect(windowFor("now", now)).toEqual({ from: now, to: now + NOW_AHEAD });
    const w = windowFor("now", now);
    const hour = 3_600_000;
    expect(overlaps({ startTime: now - hour, endTime: now + hour }, w) && fitsNow({ startTime: now - hour, endTime: now + hour })).toBe(true);
    expect(overlaps({ startTime: now + 3 * hour }, w)).toBe(false);
    expect(fitsNow({ startTime: now - hour, allDay: true })).toBe(false);
    expect(fitsNow({ startTime: now - 2 * hour, endTime: now + 8 * hour })).toBe(false);
    expect(fitsNow({ startTime: now + 30 * 60_000 })).toBe(true);
  });

  test("today runs from now to local midnight", () => {
    const w = windowFor("today", friNoon);
    expect(w.from).toBe(friNoon);
    expect(local(w.to)).toBe("2026-11-21T00:00:00-08:00");
  });

  test("tonight starts at 5pm (or now, if later) and runs to 3am", () => {
    expect(local(windowFor("tonight", friNoon).from)).toBe("2026-11-20T17:00:00-08:00");
    expect(local(windowFor("tonight", friNoon).to)).toBe("2026-11-21T03:00:00-08:00");
    const late = at("2026-11-20T21:30:00-08:00");
    expect(windowFor("tonight", late).from).toBe(late);
  });

  test("tomorrow is the next local day", () => {
    const w = windowFor("tomorrow", friNoon);
    expect([local(w.from), local(w.to)]).toEqual(["2026-11-21T00:00:00-08:00", "2026-11-22T00:00:00-08:00"]);
  });

  test("weekend is Friday 5pm through Sunday, from any weekday", () => {
    const tue = at("2026-11-17T09:00:00-08:00");
    expect([local(windowFor("weekend", tue).from), local(windowFor("weekend", tue).to)]).toEqual([
      "2026-11-20T17:00:00-08:00",
      "2026-11-23T00:00:00-08:00",
    ]);
    const sun = at("2026-11-22T10:00:00-08:00");
    expect(windowFor("weekend", sun).from).toBe(sun);
    expect(local(windowFor("weekend", sun).to)).toBe("2026-11-23T00:00:00-08:00");
  });

  test("handles the DST change (Nov 1 2026 is 25 hours long)", () => {
    const sat = at("2026-10-31T12:00:00-07:00");
    expect(local(localMidnight(sat, 1))).toBe("2026-11-01T00:00:00-07:00");
    expect(local(localMidnight(sat, 2))).toBe("2026-11-02T00:00:00-08:00");
  });
});

describe("overlaps", () => {
  const w = { from: at("2026-11-20T12:00:00-08:00"), to: at("2026-11-21T00:00:00-08:00") };
  test("includes events in progress, excludes finished ones", () => {
    expect(overlaps({ startTime: at("2026-11-20T11:00:00-08:00"), endTime: at("2026-11-20T13:00:00-08:00") }, w)).toBe(true);
    expect(overlaps({ startTime: at("2026-11-20T09:00:00-08:00"), endTime: at("2026-11-20T10:00:00-08:00") }, w)).toBe(false);
    expect(overlaps({ startTime: at("2026-11-21T00:00:00-08:00") }, w)).toBe(false);
  });

  test("events without an end last 2 hours, all-day events a day", () => {
    expect(endOf({ startTime: 0 })).toBe(2 * 3_600_000);
    expect(endOf({ startTime: 0, allDay: true })).toBe(86_400_000);
  });
});

describe("windowForDates (picked range, Pacific days)", () => {
  const friNoon = at("2026-11-20T12:00:00-08:00");

  test("covers whole days, end date inclusive", () => {
    const w = windowForDates("2026-11-25", "2026-11-28", friNoon);
    expect(local(w.from)).toBe("2026-11-25T00:00:00-08:00");
    expect(local(w.to)).toBe("2026-11-29T00:00:00-08:00");
  });

  test("a range that includes today starts now", () => {
    expect(windowForDates("2026-11-20", "2026-11-20", friNoon).from).toBe(friNoon);
  });

  test("reversed dates are swapped and far dates are clamped to the fetch window", () => {
    const w = windowForDates("2026-11-28", "2026-11-25", friNoon);
    expect(local(w.from)).toBe("2026-11-25T00:00:00-08:00");
    expect(local(windowForDates("2026-11-21", "2027-06-01", friNoon).to)).toBe("2027-03-01T00:00:00-08:00");
  });

  test("past ranges are empty and bad input throws", () => {
    const w = windowForDates("2026-11-01", "2026-11-02", friNoon);
    expect(w.to).toBe(w.from);
    expect(() => windowForDates("nov 1", "2026-11-02", friNoon)).toThrow();
  });
});
