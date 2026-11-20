import type { Adapter } from "../lib/adapter";
import { atStanford } from "../lib/geo";
import type { RawEvent } from "../lib/rawEvent";
import { CAMPUS, STANFORD_WORD, TIMEZONE } from "../lib/stanford";

/**
 * Luma's public "events near you" list (what luma.com/discover shows), centered on campus.
 * It covers the whole Bay Area, so we keep only events on campus or that name Stanford.
 * Guest counts, featured guests and ticket data are in the response; we never read them.
 */
export const SOURCE = "luma-discover";
export const DISCOVER_URL = `https://api.lu.ma/discover/get-paginated-events?latitude=${CAMPUS.lat}&longitude=${CAMPUS.lng}&pagination_limit=50`;
export const MAX_PAGES = 20;
/** sourceTag carrying the host calendar, so ingest can subscribe to Stanford club calendars it finds. */
export const LUMA_CALENDAR_TAG = "luma-calendar:";

type Entry = {
  event: {
    api_id: string;
    name: string;
    start_at: string;
    end_at?: string | null;
    timezone?: string;
    url: string;
    location_type?: string;
    visibility?: string;
    cover_url?: string | null;
    coordinate?: { latitude: number; longitude: number } | null;
    geo_address_info?: { address?: string; full_address?: string; city?: string; region?: string; country?: string; description?: string } | null;
  };
  calendar?: { api_id: string; name: string; is_personal?: boolean } | null;
  hosts?: { name?: string }[];
};
type Page = { entries: Entry[]; has_more?: boolean; next_cursor?: string | null };

export function parseLumaDiscover(page: Page): RawEvent[] {
  const out: RawEvent[] = [];
  for (const { event: e, calendar, hosts } of page.entries ?? []) {
    if (e.visibility && e.visibility !== "public") continue;
    const geo = e.geo_address_info ?? {};
    const lat = e.coordinate?.latitude;
    const lng = e.coordinate?.longitude;
    const club = calendar && !calendar.is_personal ? calendar.name : undefined;
    const hostNames = (hosts ?? []).map((h) => h.name).filter((n): n is string => !!n);
    if (!atStanford({ lat, lng, city: geo.city }, e.name, geo.address, club)) continue;
    out.push({
      source: SOURCE,
      sourceId: e.api_id,
      title: e.name,
      description: geo.description ?? "",
      url: `https://luma.com/${e.url}`,
      startsAt: e.start_at,
      endsAt: e.end_at ?? undefined,
      timezone: e.timezone || TIMEZONE,
      location: {
        online: e.location_type === "online",
        name: geo.address,
        address: geo.full_address,
        city: geo.city,
        region: geo.region,
        country: geo.country,
        lat,
        lng,
      },
      organizer: club ?? hostNames[0],
      hosts: hostNames.length ? hostNames : undefined,
      imageUrl: e.cover_url ?? undefined,
      sourceTags: calendar && club && STANFORD_WORD.test(club) ? [`${LUMA_CALENDAR_TAG}${calendar.api_id}:${club}`] : [],
    });
  }
  return out;
}

export const lumaDiscoverAdapter: Adapter = {
  source: SOURCE,
  async fetch(feed, http) {
    const out: RawEvent[] = [];
    let cursor: string | null | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const url = cursor ? `${feed.url}&pagination_cursor=${encodeURIComponent(cursor)}` : feed.url;
      const page = JSON.parse(await http.text(url, "application/json")) as Page;
      out.push(...parseLumaDiscover(page));
      cursor = page.next_cursor;
      if (!page.has_more || !cursor) break;
    }
    return out;
  },
};
