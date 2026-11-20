import type { Adapter } from "../lib/adapter";
import type { RawEvent } from "../lib/rawEvent";
import { STANFORD_WORD, TIMEZONE } from "../lib/stanford";

/** Stanford Athletics (gostanford.com) public schedule API. Only games played at Stanford. */
export const SOURCE = "gostanford";
export const SCHEDULE_URL = "https://gostanford.com/website-api/schedule-events?filter%5Bupcoming%5D=true&sort=datetime&per_page=100&include=schedule.sport";
export const MAX_PAGES = 6;

type Game = {
  id: number;
  opponent_name?: string | null;
  location?: string | null;
  venue?: string | null;
  venue_type?: string | null;
  datetime: string;
  datetime_end?: string | null;
  is_all_day?: boolean;
  tba?: string | null;
  status?: string | null;
  promo_title?: string | null;
  schedule?: { sport?: { name?: string; slug?: string } | null } | null;
};
type Page = { data: Game[]; meta?: { current_page: number; last_page: number } };

/** "2026-11-21T02:00:00.000000Z" → "2026-11-21T02:00:00Z". */
const iso = (s: string) => s.replace(/\.\d+Z$/, "Z");

export function parseGoStanford(page: Page): RawEvent[] {
  const out: RawEvent[] = [];
  for (const g of page.data ?? []) {
    const home = g.venue_type === "home" || (g.venue_type === "neutral" && STANFORD_WORD.test(g.location ?? ""));
    if (!home || /cancel|postpone/i.test(g.status ?? "")) continue;
    const sport = g.schedule?.sport?.name ?? "Stanford Athletics";
    const opponent = g.opponent_name?.trim();
    // Meets and tournaments list the event, not an opponent: "Women's Golf: Stanford Intercollegiate".
    const isMeet = !!opponent && /invitational|intercollegiate|championship|classic|open\b|meet\b|round \d|match play|tournament|relays|regional|cup\b|duals?\b/i.test(opponent);
    const title = g.promo_title?.trim() || (!opponent ? sport : isMeet ? `${sport}: ${opponent}` : `${sport} vs ${opponent}`);
    const tba = !!g.tba || g.is_all_day === true;
    out.push({
      source: SOURCE,
      sourceId: String(g.id),
      title,
      description: [g.venue, g.tba ? "Time to be announced." : ""].filter(Boolean).join(". "),
      url: g.schedule?.sport?.slug ? `https://gostanford.com/sports/${g.schedule.sport.slug}/schedule` : "https://gostanford.com/calendar",
      startsAt: iso(g.datetime),
      endsAt: g.datetime_end ? iso(g.datetime_end) : undefined,
      timezone: TIMEZONE,
      location: { online: false, name: g.venue ?? undefined, city: "Stanford", region: "CA" },
      organizer: "Stanford Athletics",
      sourceEventType: "Athletics",
      sourceTags: [sport, ...(tba ? ["all-day"] : [])],
    });
  }
  return out;
}

export const goStanfordAdapter: Adapter = {
  source: SOURCE,
  async fetch(feed, http) {
    const out: RawEvent[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const body = JSON.parse(await http.text(`${feed.url}&page=${page}`, "application/json")) as Page;
      out.push(...parseGoStanford(body));
      if (!body.meta || body.meta.current_page >= body.meta.last_page) break;
    }
    return out;
  },
};
