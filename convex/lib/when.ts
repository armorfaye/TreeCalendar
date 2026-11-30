import { TIMEZONE } from "./stanford";
import { zonedToUtc } from "./time";

export const WHENS = ["now", "today", "tonight", "tomorrow", "weekend", "week", "upcoming"] as const;
export type When = (typeof WHENS)[number];
export const isWhen = (value: unknown): value is When => WHENS.includes(value as When);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Assumed length of an event with no end time, so "happening now" still shows it. */
export const DEFAULT_DURATION = 2 * HOUR;
export const UPCOMING_DAYS = 21;
/** "Now" = happening right now or starting within this long. */
export const NOW_AHEAD = 2 * HOUR;
/** Listings this long (exhibits, all-day holds) are left out of "Now" so real events show. */
export const NOW_MAX_LENGTH = 6 * HOUR;
/** How far ahead the date picker can go; matches the Localist fetch window (days=100), which reaches into next quarter. */
export const MAX_DAYS_AHEAD = 100;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function localParts(ms: number, timeZone = TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    weekday: "short",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { year: Number(get("year")), month: Number(get("month")) - 1, day: Number(get("day")), hour: Number(get("hour")), weekday: WEEKDAYS.indexOf(get("weekday")) };
}

/** Local midnight `offsetDays` after the local day containing `ms` (DST-safe). */
export function localMidnight(ms: number, offsetDays = 0, timeZone = TIMEZONE): number {
  const { year, month, day } = localParts(ms, timeZone);
  return zonedToUtc(year, month, day + offsetDays, 0, 0, timeZone);
}

const localTime = (ms: number, offsetDays: number, hour: number, timeZone = TIMEZONE) => {
  const { year, month, day } = localParts(ms, timeZone);
  return zonedToUtc(year, month, day + offsetDays, hour, 0, timeZone);
};

/** [from, to) in UTC ms. Events overlapping this window match. */
export function windowFor(when: When, now: number, timeZone = TIMEZONE): { from: number; to: number } {
  switch (when) {
    case "now":
      return { from: now, to: now + NOW_AHEAD };
    case "today":
      return { from: now, to: localMidnight(now, 1, timeZone) };
    case "tonight":
      return { from: Math.max(now, localTime(now, 0, 17, timeZone)), to: localTime(now, 1, 3, timeZone) };
    case "tomorrow":
      return { from: localMidnight(now, 1, timeZone), to: localMidnight(now, 2, timeZone) };
    case "weekend": {
      const { weekday } = localParts(now, timeZone);
      const toSaturday = weekday === 0 ? -1 : 6 - weekday;
      const friday5pm = localTime(now, toSaturday - 1, 17, timeZone);
      return { from: Math.max(now, friday5pm), to: localMidnight(now, toSaturday + 2, timeZone) };
    }
    case "week":
      return { from: now, to: now + 7 * DAY };
    case "upcoming":
      return { from: now, to: now + UPCOMING_DAYS * DAY };
  }
}

/** Window for a picked "YYYY-MM-DD" → "YYYY-MM-DD" range (inclusive, Pacific days), clamped to now..MAX_DAYS_AHEAD. */
export function windowForDates(from: string, to: string, now: number, timeZone = TIMEZONE): { from: number; to: number } {
  const parse = (d: string) => {
    const m = DATE.exec(d);
    if (!m) throw new Error(`Bad date: ${d}`);
    return [Number(m[1]), Number(m[2]) - 1, Number(m[3])] as const;
  };
  const [first, last] = [parse(from), parse(to)].sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const start = zonedToUtc(first[0], first[1], first[2], 0, 0, timeZone);
  const end = zonedToUtc(last[0], last[1], last[2] + 1, 0, 0, timeZone);
  const lo = Math.max(now, start);
  const hi = Math.min(end, localMidnight(now, MAX_DAYS_AHEAD + 1, timeZone));
  return { from: lo, to: Math.max(lo, hi) };
}

export const endOf = (e: { startTime: number; endTime?: number; allDay?: boolean }) =>
  e.endTime ?? (e.allDay ? e.startTime + DAY : e.startTime + DEFAULT_DURATION);

export const overlaps = (e: { startTime: number; endTime?: number; allDay?: boolean }, w: { from: number; to: number }) =>
  e.startTime < w.to && endOf(e) > w.from;

/** False for all-day and very long listings, which would crowd out "Now". */
export const fitsNow = (e: { startTime: number; endTime?: number; allDay?: boolean }) => !e.allDay && endOf(e) - e.startTime < NOW_MAX_LENGTH;

/** How far back to scan by start time so multi-day events that began earlier still show. */
export const LOOKBACK_MS = 3 * DAY;
