import { LUMA_CALENDAR_TAG } from "../adapters/lumaDiscover";
import type { RawEvent } from "./rawEvent";

/**
 * Sources we find by following public links instead of listing by hand:
 * - Luma calendars of Stanford clubs that host events near campus (subscribed as iCal feeds).
 * - Partiful, Luma and Eventbrite event pages linked from a Stanford listing. Organizers posted
 *   those links on a public Stanford calendar; pages marked noindex (private) parse to nothing.
 */
export type DiscoveredFeed = { source: string; name: string; url: string; tier: string; intervalMinutes: number };

export const LINKED_SOURCE = "linked";
export const MAX_DISCOVERED_PER_RUN = 30;

const LINK_PATTERNS: [string, RegExp][] = [
  ["Partiful", /https?:\/\/(?:www\.)?partiful\.com\/e\/[A-Za-z0-9_-]+/g],
  ["Luma", /https?:\/\/(?:www\.)?(?:lu\.ma|luma\.com)\/(?!discover\b|signin\b|create\b|calendar\b|home\b|explore\b|pricing\b|ios\b|android\b|u\/|user\/)[A-Za-z0-9-]{5,40}(?![A-Za-z0-9/-])/g],
  ["Eventbrite", /https?:\/\/(?:www\.)?eventbrite\.com\/e\/[A-Za-z0-9-]+/g],
];

/** Drop query strings, fragments and trailing punctuation so the same page maps to one feed. */
const cleanUrl = (url: string) => url.replace(/[?#].*$/, "").replace(/[.,;:)\]]+$/, "");

export function discoverFeeds(raws: RawEvent[]): DiscoveredFeed[] {
  const found = new Map<string, DiscoveredFeed>();
  for (const raw of raws) {
    for (const tag of raw.sourceTags ?? []) {
      if (!tag.startsWith(LUMA_CALENDAR_TAG)) continue;
      const [id, ...name] = tag.slice(LUMA_CALENDAR_TAG.length).split(":");
      const url = `https://api.lu.ma/ics/get?entity=calendar&id=${id}`;
      found.set(url, { source: `luma-${id}`, name: `${name.join(":")} (Luma)`, url, tier: "ical", intervalMinutes: 360 });
    }
    const text = `${raw.description}\n${raw.url}`;
    for (const [site, pattern] of LINK_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        const url = cleanUrl(match[0]);
        if (url === raw.url) continue;
        if (!found.has(url)) found.set(url, { source: LINKED_SOURCE, name: `${site}: linked from “${raw.title.slice(0, 60)}”`, url, tier: "JSON-LD", intervalMinutes: 720 });
      }
    }
  }
  return [...found.values()].slice(0, MAX_DISCOVERED_PER_RUN);
}

/** A linked single-event page is retired once its event is over or the page shows nothing public. */
export function shouldRetire(raws: RawEvent[], now: number): boolean {
  const DAY = 86_400_000;
  return raws.every((r) => Date.parse(r.endsAt ?? r.startsAt) < now - DAY);
}
