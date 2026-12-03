/**
 * Where TreeCalendar's events come from, for the public "Data sources" page. Open to signed-out
 * visitors. Lists only public sources (feeds); students' own calendars and forwarding addresses
 * never appear here.
 */
import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { EMAIL_TIER } from "./inbound";

const MAX_DISCOVERED_NAMES = 40;

/** Human pages for sources whose feed URL is an API endpoint. */
const HOMEPAGES: Record<string, string> = {
  localist: "https://events.stanford.edu",
  cardinalengage: "https://cardinalengage.stanford.edu",
  grove: "https://grove.stanford.edu/events",
  gostanford: "https://gostanford.com",
  "luma-discover": "https://lu.ma",
  eventbrite: "https://www.eventbrite.com",
};

const METHODS: Record<string, string> = {
  localist: "Public events API",
  cardinalengage: "Public RSS feed",
  grove: "Public web page",
  gostanford: "Public schedule",
  "luma-discover": "Public listing",
  eventbrite: "Public search results",
};

const TIER_METHODS: Record<string, string> = {
  localist: "Public events API",
  ical: "Public calendar feed (iCal)",
  "JSON-LD": "Event data published on the page",
  extraction: "Public web page, read by an AI model",
  [EMAIL_TIER]: "Public mailing list, read by an AI model",
};

export function homepageOf(feed: Pick<Doc<"feeds">, "source" | "url" | "tier">): string | null {
  if (HOMEPAGES[feed.source]) return HOMEPAGES[feed.source];
  if (feed.tier === EMAIL_TIER) {
    const address = feed.url.replace(/^mailto:/, "");
    const m = /^([^@]+)@lists\.stanford\.edu$/i.exec(address);
    return m ? `https://mailman.stanford.edu/mailman/listinfo/${m[1].toLowerCase()}` : null;
  }
  try {
    const url = new URL(feed.url);
    if (url.hostname === "api.lu.ma") return "https://lu.ma";
    return url.origin + (url.pathname.startsWith("/api") ? "" : url.pathname);
  } catch {
    return null;
  }
}

export const methodOf = (feed: Pick<Doc<"feeds">, "source" | "tier">) => METHODS[feed.source] ?? (feed.tier ? TIER_METHODS[feed.tier] : undefined) ?? "Public web page";

function statusOf(feed: Doc<"feeds">): "ok" | "error" | "waiting" | "paused" {
  if (!feed.enabled) return "paused";
  if (feed.lastStatus === "error") return "error";
  return feed.lastFetchedAt ? "ok" : "waiting";
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const feeds = await ctx.db.query("feeds").collect();
    const main = feeds.filter((f) => !f.discoveredFrom);
    const discovered = feeds.filter((f) => f.discoveredFrom && f.enabled);
    const row = (f: Doc<"feeds">) => ({
      name: f.name,
      homepage: homepageOf(f),
      method: methodOf(f),
      everyMinutes: f.tier === EMAIL_TIER ? null : f.intervalMinutes,
      lastUpdated: f.lastFetchedAt ?? null,
      status: statusOf(f),
    });
    return {
      sources: main.filter((f) => f.tier !== EMAIL_TIER).map(row).sort((a, b) => a.name.localeCompare(b.name)),
      lists: main.filter((f) => f.tier === EMAIL_TIER && f.enabled).map(row).sort((a, b) => a.name.localeCompare(b.name)),
      discovered: {
        count: discovered.length,
        names: [...new Set(discovered.map((f) => f.name))].sort().slice(0, MAX_DISCOVERED_NAMES),
      },
    };
  },
});
