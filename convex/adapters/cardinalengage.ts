import type { Adapter } from "../lib/adapter";
import type { RawEvent } from "../lib/rawEvent";
import { TIMEZONE } from "../lib/stanford";
import { FOOD_PROVIDED_TAG } from "../lib/tagger";

/**
 * CardinalEngage (CampusGroups) is where student orgs post events. Most of it needs a SUNet login,
 * which we never use; this reads only the public RSS feed that groups opt into. Items with a
 * non-zero privacyLevel are restricted to members on CardinalEngage itself, so we skip them too.
 */
export const SOURCE = "cardinalengage";
export const RSS_URL = "https://cardinalengage.stanford.edu/rss_events";
const HIDDEN_LOCATION = /sign in to display|private location/i;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m)
    .trim();

function field(item: string, tag: string): string | undefined {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(item);
  const value = m ? decode(m[1]) : "";
  return value || undefined;
}

/** "2026-12-03T12:00:00.0000000-08:00" → "2026-12-03T12:00:00-08:00". */
const isoOf = (value?: string) => value?.replace(/\.\d+(?=[+-]\d{2}:\d{2}$|Z$)/, "");

export function parseCardinalEngage(xml: string): RawEvent[] {
  const out: RawEvent[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    if ((field(item, "privacyLevel") ?? "0") !== "0" || field(item, "eventDelete") === "1") continue;
    const id = field(item, "eventId");
    const title = field(item, "title");
    const startsAt = isoOf(field(item, "eventStartDateTime"));
    if (!id || !title || !startsAt) continue;
    const place = field(item, "eventLocation");
    const online = /online|virtual/i.test(field(item, "locationType") ?? "");
    const topics = (field(item, "eventTopics") ?? "").split(",").map((t) => t.trim()).filter(Boolean);
    const type = field(item, "eventType");
    out.push({
      source: SOURCE,
      sourceId: id,
      title,
      description: field(item, "fullDescription") ?? field(item, "description") ?? "",
      url: field(item, "eventLink") ?? field(item, "link") ?? RSS_URL,
      startsAt,
      endsAt: isoOf(field(item, "eventEndDateTime")),
      timezone: TIMEZONE,
      location: {
        online,
        name: place && !HIDDEN_LOCATION.test(place) ? place : undefined,
        city: online ? undefined : "Stanford",
        region: online ? undefined : "CA",
      },
      organizer: field(item, "group"),
      imageUrl: field(item, "eventPhotoFullUrl"),
      sourceEventType: type,
      sourceTags: [
        ...topics,
        `group-type:${field(item, "groupType") ?? "student org"}`,
        ...(field(item, "foodProvided") === "1" ? [FOOD_PROVIDED_TAG] : []),
        ...(field(item, "allDayEvent") === "1" ? ["all-day"] : []),
      ],
    });
  }
  return out;
}

export const cardinalEngageAdapter: Adapter = {
  source: SOURCE,
  async fetch(feed, http) {
    return parseCardinalEngage(await http.text(feed.url, "application/rss+xml, text/xml"));
  },
};
