import type { Adapter } from "../lib/adapter";
import type { RawEvent } from "../lib/rawEvent";
import { TIMEZONE } from "../lib/stanford";
import { toZonedIso, zonedToUtc } from "../lib/time";
import { ALL_DAY_TAG } from "../normalize";

/**
 * Grove (grove.stanford.edu) is a public student-group calendar: undergrad clubs, class councils,
 * GSC. No feed; the /events page (robots.txt: Allow /) embeds its events in the Next.js data
 * payload as `initialEvents`, so one request gets everything. Only `visibility: "public"` items
 * are kept, and RSVP links are not followed (no attendee data).
 */
export const SOURCE = "grove";
export const ORIGIN = "https://grove.stanford.edu";
export const LISTING_URL = `${ORIGIN}/events`;

type Occurrence = { date: string; start_time?: string | null; end_time?: string | null; venues?: string[] };
type GroveEvent = {
  id: string;
  event_name: string;
  organization_name?: string;
  organization_type?: string;
  description?: string;
  image_url?: string | null;
  info_url?: string | null;
  visibility?: string;
  venues?: string[];
  occurrences?: Occurrence[];
};

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{1,2}):(\d{2})/;

/** Pulls the `initialEvents` array out of the page's `self.__next_f.push([1, "..."])` chunks. */
export function extractGroveEvents(html: string): GroveEvent[] {
  const payload = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse(`"${m[1]}"`) as string).join("");
  const key = '"initialEvents":';
  const at = payload.indexOf(key);
  if (at < 0) throw new Error("Grove page has no initialEvents (layout changed?)");
  const start = at + key.length;
  // Find the matching close bracket, respecting strings.
  let depth = 0;
  let inString = false;
  for (let i = start; i < payload.length; i++) {
    const c = payload[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      depth--;
      if (depth === 0) {
        const events = JSON.parse(payload.slice(start, i + 1)) as unknown[];
        return resolveRefs(events, events) as GroveEvent[];
      }
    }
  }
  throw new Error("Grove initialEvents is truncated");
}

/**
 * Next.js dedupes repeated values as references: "$14:props:initialEvents:5:venues" means
 * "the same value as initialEvents[5].venues". Other "$..." markers ($undefined etc.) become undefined.
 */
function resolveRefs(value: unknown, root: unknown[], depth = 0): unknown {
  if (depth > 8) return undefined;
  if (typeof value === "string") {
    if (!value.startsWith("$")) return value;
    if (value.startsWith("$$")) return value.slice(1);
    const at = value.indexOf(":props:initialEvents:");
    if (at < 0) return undefined;
    let target: unknown = root;
    for (const key of value.slice(at + ":props:initialEvents:".length).split(":")) {
      target = target && typeof target === "object" ? (target as Record<string, unknown>)[key] : undefined;
    }
    return resolveRefs(target, root, depth + 1);
  }
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, root, depth + 1));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, root, depth + 1)]));
  return value;
}

const asList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

const absolute = (url?: string | null) => (url ? new URL(url, ORIGIN).toString() : undefined);

export function parseGrove(html: string): RawEvent[] {
  const out: RawEvent[] = [];
  for (const e of extractGroveEvents(html)) {
    if (e.visibility !== "public" || !e.id || !e.event_name?.trim()) continue;
    for (const o of e.occurrences ?? []) {
      const d = DATE.exec(o.date ?? "");
      if (!d) continue;
      const [year, month, day] = [Number(d[1]), Number(d[2]) - 1, Number(d[3])];
      const start = TIME.exec(o.start_time ?? "");
      const end = TIME.exec(o.end_time ?? "");
      const allDay = !start;
      const startMs = zonedToUtc(year, month, day, start ? Number(start[1]) : 0, start ? Number(start[2]) : 0, TIMEZONE);
      let endMs = allDay ? zonedToUtc(year, month, day + 1, 0, 0, TIMEZONE) : end ? zonedToUtc(year, month, day, Number(end[1]), Number(end[2]), TIMEZONE) : undefined;
      if (endMs !== undefined && endMs <= startMs) endMs += 24 * 3_600_000; // ends after midnight
      const venue = [...asList(o.venues), ...asList(e.venues)].find((v) => v.trim())?.trim();
      out.push({
        source: SOURCE,
        sourceId: `${e.id}#${o.date}`,
        title: e.event_name.trim(),
        description: e.description?.trim() ?? "",
        url: absolute(e.info_url) ?? `${ORIGIN}/events/${e.id}?date=${o.date}`,
        startsAt: toZonedIso(startMs, TIMEZONE),
        ...(endMs !== undefined ? { endsAt: toZonedIso(endMs, TIMEZONE) } : {}),
        timezone: TIMEZONE,
        location: { online: false, ...(venue ? { name: venue } : {}), city: "Stanford", region: "CA" },
        organizer: e.organization_name?.trim() || undefined,
        imageUrl: absolute(e.image_url),
        sourceTags: [...(e.organization_type ? [`group-type:${e.organization_type}`] : []), ...(allDay ? [ALL_DAY_TAG] : [])],
      });
    }
  }
  return out;
}

export const groveAdapter: Adapter = {
  source: SOURCE,
  async fetch(feed, http) {
    return parseGrove(await http.text(feed.url, "text/html"));
  },
};
