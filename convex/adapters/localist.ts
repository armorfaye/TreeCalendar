import type { Adapter, Feed, Http } from "../lib/adapter";
import { httpsUrl } from "../lib/media";
import type { RawEvent } from "../lib/rawEvent";
import { TIMEZONE } from "../lib/stanford";
import { ALL_DAY_TAG } from "../normalize";

/**
 * Localist JSON API (events.stanford.edu runs Localist). The feed URL is an /api/2/events URL;
 * this adapter walks its pages. robots.txt allows /api/ with Crawl-Delay: 1, which lib/http.ts honors.
 */
export const MAX_PAGES = 25;

type Named = { name?: string };
type LocalistEvent = {
  id: number;
  title?: string;
  status?: string;
  private?: boolean;
  description_text?: string;
  description?: string;
  location_name?: string;
  room_number?: string | null;
  address?: string;
  location?: string;
  experience?: string;
  geo?: { latitude?: string | number | null; longitude?: string | number | null; city?: string | null; state?: string | null };
  departments?: Named[];
  filters?: { event_types?: Named[]; event_subject?: Named[]; event_audience?: Named[] };
  keywords?: string[];
  tags?: string[];
  free?: boolean;
  photo_url?: string;
  localist_url?: string;
  url?: string;
  event_instances?: { event_instance: { id: number; start: string; end?: string | null; all_day?: boolean } }[];
};

export type LocalistPage = {
  events: { event: LocalistEvent }[];
  page?: { current: number; total: number };
};

const num = (value: unknown) => {
  const n = typeof value === "string" ? Number.parseFloat(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : undefined;
};

const names = (list?: Named[]) => (list ?? []).map((x) => x.name?.trim()).filter((x): x is string => !!x);

export function parseLocalist(page: LocalistPage, source: string): RawEvent[] {
  const out: RawEvent[] = [];
  for (const { event: e } of page.events ?? []) {
    if (!e.title || e.private || (e.status && e.status !== "live")) continue;
    const types = names(e.filters?.event_types);
    const sourceTags = [
      ...types,
      ...names(e.filters?.event_subject),
      ...names(e.filters?.event_audience).map((a) => `audience:${a}`),
      ...(e.tags ?? []),
    ];
    const online = e.experience === "virtual";
    const room = e.room_number?.trim();
    const venue = [e.location_name?.trim(), room].filter(Boolean).join(", ") || undefined;
    const lat = num(e.geo?.latitude);
    const lng = num(e.geo?.longitude);
    for (const { event_instance: instance } of e.event_instances ?? []) {
      if (!instance?.start) continue;
      out.push({
        source,
        sourceId: String(instance.id),
        title: e.title.trim(),
        description: e.description_text?.trim() || e.description || "",
        url: e.localist_url || e.url || "",
        startsAt: instance.start,
        ...(instance.end ? { endsAt: instance.end } : {}),
        timezone: TIMEZONE,
        location: online
          ? { online: true }
          : {
              online: false,
              ...(venue ? { name: venue } : {}),
              ...(e.address || e.location ? { address: e.address || e.location } : {}),
              ...(e.geo?.city ? { city: e.geo.city } : {}),
              ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
            },
        ...(names(e.departments)[0] ? { organizer: names(e.departments)[0] } : {}),
        ...(httpsUrl(e.photo_url) ? { imageUrl: httpsUrl(e.photo_url) } : {}),
        sourceTags: instance.all_day ? [...sourceTags, ALL_DAY_TAG] : sourceTags,
        ...(types[0] ? { sourceEventType: types[0] } : {}),
      });
    }
  }
  return out.filter((e) => e.url);
}

export async function fetchLocalist(feed: Feed, http: Http, maxPages = MAX_PAGES): Promise<RawEvent[]> {
  const out: RawEvent[] = [];
  for (let n = 1; n <= maxPages; n++) {
    const url = new URL(feed.url);
    url.searchParams.set("page", String(n));
    const page = JSON.parse(await http.text(url.toString(), "application/json")) as LocalistPage;
    out.push(...parseLocalist(page, feed.source));
    if (!page.page || page.page.current >= page.page.total) break;
  }
  return out;
}

export const localistAdapter: Adapter = { source: "localist", fetch: fetchLocalist };
