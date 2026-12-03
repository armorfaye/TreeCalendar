import { parse, type HTMLElement } from "node-html-parser";
import type { Adapter } from "../lib/adapter";
import type { RawEvent } from "../lib/rawEvent";
import { TIMEZONE } from "../lib/stanford";
import { STANFORD_VENUES } from "../lib/stanfordVenues";
import { STANFORD_SITE_FEEDS } from "./stanfordSiteFeeds";

/**
 * Event listings on department, center and program websites (*.stanford.edu).
 *
 * Most are Stanford Sites (Drupal "stanford_events"): each item is an `.su-event-list-item`
 * with `<time datetime="2026-12-03T15:00:00-08:00">` start/end, a heading link and a location.
 * Other templates are read generically: a list item / article / card that has a `<time datetime>`
 * and a heading link. Items that link to events.stanford.edu are skipped (the Localist feed
 * already has them); everything else is the site's own event.
 */
export const SOURCE = "stanford-sites";
export const ALL_DAY = "all-day";
const LOCALIST = /^https?:\/\/events\.stanford\.edu\//i;
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:?\d{2}|Z)?)?$/;
const CONTAINERS = ".su-event-list-item, article, li, .views-row, .card, .event, [class*=event-item], [class*=event-card], [class*=event-teaser]";

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

function absolute(href: string | undefined, base: string): string | undefined {
  if (!href) return undefined;
  try {
    const u = new URL(href, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Smallest enclosing listing card for a <time>, so each event's fields come from its own card. */
function containerOf(el: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el.parentNode as HTMLElement | null;
  for (let depth = 0; cur && depth < 8; depth++) {
    if (cur.tagName && cur.text.length > 2500) return null; // climbed past the card
    if (cur.tagName && cur.matches?.(CONTAINERS) && headingLink(cur)) return cur;
    cur = cur.parentNode as HTMLElement | null;
  }
  return null;
}

/** The card's title link: a heading link first, then a title-classed link; never a type/tag link. */
function headingLink(item: HTMLElement): HTMLElement | null {
  for (const sel of ["h2 a", "h3 a", "h4 a", "a[class*=title]", ".su-event-list-item__details a"]) {
    const a = item.querySelectorAll(sel).find((x) => !x.closest(".event-list-item__type, [class*=event-type], nav, .menu"));
    if (a) return a;
  }
  return null;
}

/** Coordinates only for a venue that starts with an exact events.stanford.edu venue name ("Sweet Hall 020"). */
export function venueCoords(venue: string): { lat: number; lng: number } | undefined {
  const v = venue.toLowerCase();
  for (const [name, lat, lng] of STANFORD_VENUES) {
    const n = name.toLowerCase();
    if (v === n || v.startsWith(n + " ") || v.startsWith(n + ",") || v.startsWith(n + " -")) return { lat, lng };
  }
  return undefined;
}

function withZone(dt: string): string | null {
  if (!ISO.test(dt)) return null;
  if (/T/.test(dt) && !/([+-]\d{2}:?\d{2}|Z)$/.test(dt)) return null; // no offset: ambiguous, skip
  return dt;
}

export function parseStanfordSite(html: string, pageUrl: string, siteName?: string): RawEvent[] {
  const root = parse(html, { comment: false });
  const out = new Map<string, RawEvent>();
  const seen = new Set<HTMLElement>();
  const cards = root.querySelectorAll(".su-event-list-item");
  const items = cards.length ? cards : root.querySelectorAll("time[datetime]").map(containerOf);
  for (const item of items) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    const times = item.querySelectorAll("time[datetime]").map((t) => withZone(t.getAttribute("datetime") ?? ""));
    const start = times[0];
    if (!start) continue;
    const link = headingLink(item);
    const title = clean(link?.text);
    const url = absolute(link?.getAttribute("href"), pageUrl);
    if (!title || !url || LOCALIST.test(url) || title.length < 4) continue;
    const allDay = !start.includes("T");
    const end = times[1] && times[1] !== start ? times[1] : undefined;
    const location = clean(item.querySelector(".views-field-su-event-location, [class*=location]")?.text).replace(/^Location:?\s*/i, "");
    const type = clean(item.querySelector(".event-list-item__type, [class*=event-type]")?.text);
    const online = /\b(zoom|online|virtual|webinar)\b/i.test(location) && !/\b(and|&|\+|hybrid|room|hall|building)\b/i.test(location);
    const startsAt = allDay ? `${start}T00:00:00-08:00` : start;
    const id = `${url}#${startsAt}`;
    out.set(id, {
      source: SOURCE,
      sourceId: id,
      title,
      description: clean(item.querySelector(".su-event-list-item__details p, [class*=summary], [class*=dek], p")?.text).slice(0, 600),
      url,
      startsAt,
      endsAt: allDay ? undefined : end ?? undefined,
      timezone: TIMEZONE,
      location: { online, name: location || undefined, city: online || !location ? undefined : "Stanford", ...(online || !location ? {} : venueCoords(location)) },
      organizer: siteName,
      sourceEventType: type || undefined,
      sourceTags: allDay ? [ALL_DAY] : [],
    });
  }
  return [...out.values()];
}

export const stanfordSitesAdapter: Adapter = {
  source: SOURCE,
  async fetch(feed, http) {
    const html = await http.text(feed.url, "text/html");
    return parseStanfordSite(html, feed.url, feed.name.replace(/\s*\(events\)$/i, ""));
  },
};

export { STANFORD_SITE_FEEDS };
