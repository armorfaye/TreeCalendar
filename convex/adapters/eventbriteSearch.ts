import type { Adapter } from "../lib/adapter";
import { atStanford } from "../lib/geo";
import type { RawEvent } from "../lib/rawEvent";
import { parseEventPage } from "./jsonld";

/**
 * Eventbrite's public "events in Stanford, CA" search pages (schema.org ItemList of Events).
 * The search spans the mid-Peninsula, so we keep events on campus or at a Stanford venue.
 */
export const SOURCE = "eventbrite";
export const SEARCH_URL = "https://www.eventbrite.com/d/ca--stanford/all-events/";
export const MAX_PAGES = 5;

const keep = (e: RawEvent) => !e.location.online && atStanford(e.location, e.location.name, e.title, e.organizer);

export function parseEventbriteSearch(html: string, pageUrl: string): RawEvent[] {
  return parseEventPage(html, pageUrl, { listingPage: true })
    .filter(keep)
    .map((e) => ({ ...e, source: SOURCE }));
}

export const eventbriteSearchAdapter: Adapter = {
  source: SOURCE,
  async fetch(feed, http) {
    const seen = new Map<string, RawEvent>();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = page === 1 ? feed.url : `${feed.url}?page=${page}`;
      const all = parseEventPage(await http.text(url, "text/html"), url, { listingPage: true });
      if (all.length === 0) break;
      for (const e of all.filter(keep)) seen.set(e.sourceId, { ...e, source: SOURCE });
    }
    return [...seen.values()];
  },
};
