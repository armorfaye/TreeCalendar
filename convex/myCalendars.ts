/**
 * A student's own calendars (Stanford Outlook, Google, Canvas, iCloud, any ICS link), shown next
 * to campus events in the Calendar tab. Everything here is private to the student who added it.
 *
 * These are not scraped sources: the student hands us a subscribe link for their own calendar and
 * we read it the way a calendar app would, so robots.txt (which governs crawlers) isn't consulted.
 * Fetches still go through the shared 1 request/second per domain throttle.
 */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx } from "./_generated/server";
import { parseIcal } from "./adapters/ical";
import { MAX_REDIRECTS, throttledFetch } from "./lib/http";
import { currentUser, hitRateLimit, requireUser } from "./lib/me";
import { ALL_DAY_TAG } from "./normalize";
import { KIND_LABEL, checkSubscribeUrl } from "./lib/subscribeUrl";

const MINUTE = 60_000;
const DAY = 86_400_000;
export const MAX_CALENDARS = 12;
export const MAX_EVENTS_PER_CALENDAR = 2500;
export const MAX_FEED_BYTES = 8 * 1024 * 1024;
export const SYNC_INTERVAL_MS = 60 * MINUTE;
const RETRY_AFTER_ERROR_MS = 3 * 60 * MINUTE;
const LOOKBACK_DAYS = 60;
const HORIZON_DAYS = 240;
/** Long events (trips, multi-day conferences) that started before the visible range still show. */
const RANGE_LOOKBACK_MS = 14 * DAY;
const MAX_RANGE_MS = 50 * DAY;
const MAX_RANGE_RESULTS = 2000;
const MAX_NAME = 60;
const MAX_DESCRIPTION = 2000;

const myEventInput = v.object({
  uid: v.string(),
  title: v.string(),
  startTime: v.number(),
  endTime: v.number(),
  allDay: v.boolean(),
  timezone: v.string(),
  location: v.optional(v.string()),
  isOnline: v.boolean(),
  description: v.optional(v.string()),
  url: v.optional(v.string()),
});
type MyEventInput = typeof myEventInput.type;

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

async function ownCalendar(ctx: Parameters<typeof requireUser>[0], id: Id<"my_calendars">) {
  const user = await requireUser(ctx);
  const cal = await ctx.db.get(id);
  if (!cal || cal.userId !== user._id) throw new ConvexError({ code: "not_found", message: "Calendar not found" });
  return { user, cal };
}

/** What the app sees: no subscribe link, only where it points. */
const summary = (c: Doc<"my_calendars">) => ({
  _id: c._id,
  name: c.name,
  host: c.host,
  kind: c.kind,
  lastFetchedAt: c.lastFetchedAt ?? null,
  lastError: c.lastError ?? null,
  eventCount: c.eventCount ?? null,
  syncing: c.kind !== "email" && c.lastFetchedAt === undefined && c.lastError === undefined,
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const rows = await ctx.db
      .query("my_calendars")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(MAX_CALENDARS);
    return rows.map(summary);
  },
});

/** The student's own events overlapping [from, to), for the calendar grid. */
export const range = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    if (!(to > from)) return [];
    const end = Math.min(to, from + MAX_RANGE_MS);
    const rows = await ctx.db
      .query("my_events")
      .withIndex("by_user_start", (q) => q.eq("userId", user._id).gte("startTime", from - RANGE_LOOKBACK_MS).lt("startTime", end))
      .take(MAX_RANGE_RESULTS * 2);
    return rows
      .filter((e) => e.endTime > from)
      .slice(0, MAX_RANGE_RESULTS)
      .map((e) => ({
        _id: e._id,
        calendarId: e.calendarId,
        title: e.title,
        startTime: e.startTime,
        endTime: e.endTime,
        allDay: e.allDay,
        venue: e.location,
        isOnline: e.isOnline,
        description: e.description,
        url: e.url,
      }));
  },
});

export const add = mutation({
  args: { url: v.string(), name: v.optional(v.string()) },
  returns: v.id("my_calendars"),
  handler: async (ctx, { url, name }) => {
    const user = await requireUser(ctx);
    const checked = checkSubscribeUrl(url);
    if (!checked.ok) throw new ConvexError({ code: checked.code, message: checked.message });
    const existing = await ctx.db
      .query("my_calendars")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    if (existing.some((c) => c.url === checked.url)) throw new ConvexError({ code: "duplicate", message: "You've already added this calendar" });
    if (existing.length >= MAX_CALENDARS) throw new ConvexError({ code: "too_many", message: `You can add up to ${MAX_CALENDARS} calendars` });
    await hitRateLimit(ctx, user._id, "my_calendar_add", 30, DAY, "Too many calendars added today. Try again tomorrow.");
    const now = Date.now();
    const id = await ctx.db.insert("my_calendars", {
      userId: user._id,
      name: cleanName(name ?? "") || KIND_LABEL[checked.kind],
      url: checked.url,
      host: checked.host,
      kind: checked.kind,
      createdAt: now,
      nextFetchAt: now + SYNC_INTERVAL_MS,
    });
    await ctx.scheduler.runAfter(0, internal.myCalendars.sync, { calendarId: id });
    return id;
  },
});

export const rename = mutation({
  args: { id: v.id("my_calendars"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, name }) => {
    const { cal } = await ownCalendar(ctx, id);
    const clean = cleanName(name);
    if (!clean) throw new ConvexError({ code: "bad_name", message: "Give the calendar a name" });
    await ctx.db.patch(cal._id, { name: clean });
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("my_calendars") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { cal } = await ownCalendar(ctx, id);
    await deleteCalendar(ctx, cal._id);
    return null;
  },
});

/** Re-reads the calendar now (the cron otherwise does it hourly). */
export const refresh = mutation({
  args: { id: v.id("my_calendars") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { user, cal } = await ownCalendar(ctx, id);
    if (cal.kind === "email") return null; // filled by forwarded emails, nothing to fetch
    await hitRateLimit(ctx, user._id, "my_calendar_refresh", 30, DAY, "Refreshed too often today. It still updates every hour on its own.");
    await ctx.db.patch(cal._id, { nextFetchAt: Date.now() + SYNC_INTERVAL_MS });
    await ctx.scheduler.runAfter(0, internal.myCalendars.sync, { calendarId: cal._id });
    return null;
  },
});

export async function deleteCalendar(ctx: Pick<MutationCtx, "db">, id: Id<"my_calendars">) {
  const events = await ctx.db
    .query("my_events")
    .withIndex("by_calendar", (q) => q.eq("calendarId", id))
    .collect();
  for (const e of events) await ctx.db.delete(e._id);
  await ctx.db.delete(id);
}

// ---------------------------------------------------------------------------------------------
// Sync

export const getForSync = internalQuery({
  args: { calendarId: v.id("my_calendars") },
  handler: async (ctx, { calendarId }) => {
    const cal = await ctx.db.get(calendarId);
    return cal && cal.kind !== "email" ? { url: cal.url, userId: cal.userId } : null;
  },
});

/** Replaces a calendar's events with what the feed holds now (diffed by UID). */
export const applySync = internalMutation({
  args: {
    calendarId: v.id("my_calendars"),
    url: v.string(),
    events: v.optional(v.array(myEventInput)),
    error: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { calendarId, url, events, error }) => {
    const cal = await ctx.db.get(calendarId);
    // Deleted, or the link changed while we were fetching: drop this result.
    if (!cal || cal.url !== url) return null;
    const now = Date.now();
    if (error !== undefined || !events) {
      await ctx.db.patch(cal._id, { lastError: (error ?? "Couldn't read this calendar").slice(0, 300), nextFetchAt: now + RETRY_AFTER_ERROR_MS });
      return null;
    }
    const existing = await ctx.db
      .query("my_events")
      .withIndex("by_calendar", (q) => q.eq("calendarId", cal._id))
      .collect();
    const byUid = new Map(existing.map((e) => [e.uid, e]));
    const seen = new Set<string>();
    for (const e of events) {
      if (seen.has(e.uid)) continue;
      seen.add(e.uid);
      const row = { ...e, userId: cal.userId, calendarId: cal._id };
      const old = byUid.get(e.uid);
      if (!old) await ctx.db.insert("my_events", row);
      else if (!sameEvent(old, row)) await ctx.db.replace(old._id, row);
    }
    for (const old of existing) if (!seen.has(old.uid)) await ctx.db.delete(old._id);
    await ctx.db.patch(cal._id, { lastFetchedAt: now, lastError: undefined, eventCount: seen.size, nextFetchAt: now + SYNC_INTERVAL_MS });
    return null;
  },
});

const FIELDS = ["title", "startTime", "endTime", "allDay", "timezone", "location", "isOnline", "description", "url"] as const;
const sameEvent = (a: Doc<"my_events">, b: MyEventInput) => FIELDS.every((k) => a[k] === b[k]);

export const sync = internalAction({
  args: { calendarId: v.id("my_calendars") },
  returns: v.null(),
  handler: async (ctx, { calendarId }) => {
    const cal = await ctx.runQuery(internal.myCalendars.getForSync, { calendarId });
    if (!cal) return null;
    let events: MyEventInput[] | undefined;
    let error: string | undefined;
    try {
      const ics = await fetchFeed(ctx, cal.url);
      events = toMyEvents(ics, cal.url, new Date());
    } catch (err) {
      error = friendlyError(err);
    }
    await ctx.runMutation(internal.myCalendars.applySync, { calendarId, url: cal.url, events, error });
    return null;
  },
});

/** Cron: re-read calendars that are due, a few at a time. */
export const syncDue = internalMutation({
  args: { limit: v.optional(v.number()) },
  returns: v.number(),
  handler: async (ctx, { limit }) => {
    const now = Date.now();
    const due = await ctx.db
      .query("my_calendars")
      .withIndex("by_nextFetchAt", (q) => q.lte("nextFetchAt", now))
      .take(limit ?? 40);
    for (const cal of due) {
      // Push it out first so a slow sync isn't scheduled twice; applySync sets the real next time.
      await ctx.db.patch(cal._id, { nextFetchAt: now + SYNC_INTERVAL_MS });
      await ctx.scheduler.runAfter(0, internal.myCalendars.sync, { calendarId: cal._id });
    }
    return due.length;
  },
});

class FeedError extends Error {}

async function fetchFeed(ctx: Pick<ActionCtx, "runMutation">, url: string): Promise<string> {
  let current = url;
  for (let hop = 0; ; hop++) {
    const res = await throttledFetch(ctx, current, "text/calendar, text/plain;q=0.8, */*;q=0.5", "manual");
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new FeedError(`The calendar server answered ${res.status}`);
      if (hop >= MAX_REDIRECTS) throw new FeedError("The link redirects too many times");
      const next = checkSubscribeUrl(new URL(location, current).toString());
      if (!next.ok) throw new FeedError("The link redirects somewhere we can't follow");
      current = next.url;
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new FeedError("The calendar server refused access. The link may be private, expired or turned off.");
    if (res.status === 404 || res.status === 410) throw new FeedError("The calendar wasn't found. The link may have been reset or unpublished.");
    if (!res.ok) throw new FeedError(`The calendar server answered ${res.status}`);
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > MAX_FEED_BYTES) throw new FeedError("This calendar is too big to import");
    const text = await res.text();
    if (text.length > MAX_FEED_BYTES) throw new FeedError("This calendar is too big to import");
    return text;
  }
}

function friendlyError(err: unknown): string {
  if (err instanceof FeedError) return err.message;
  const message = err instanceof Error ? err.message : String(err);
  if (/not an iCalendar/i.test(message)) return "That link isn't a calendar feed. Use the ICS / iCal subscribe link, not the calendar's web page.";
  return "Couldn't read this calendar. Check the link and try again.";
}

/** Parses a student's ICS into my_events rows: private events kept, 60 days back to 240 ahead. */
export function toMyEvents(ics: string, feedUrl: string, now: Date): MyEventInput[] {
  const raws = parseIcal(ics, {
    source: "mine",
    feedUrl,
    now,
    lookbackDays: LOOKBACK_DAYS,
    horizonDays: HORIZON_DAYS,
    includePrivate: true,
    markAllDay: true,
    defaultTimezone: "America/Los_Angeles",
  });
  return raws.slice(0, MAX_EVENTS_PER_CALENDAR).map((r) => {
    const startTime = Date.parse(r.startsAt);
    const location = r.location.address ?? r.location.name;
    return {
      uid: r.sourceId,
      title: r.title.slice(0, 300),
      startTime,
      endTime: Math.max(Date.parse(r.endsAt ?? r.startsAt), startTime),
      allDay: (r.sourceTags ?? []).includes(ALL_DAY_TAG),
      timezone: r.timezone,
      ...(location ? { location: location.slice(0, 300) } : {}),
      isOnline: r.location.online,
      ...(r.description ? { description: r.description.slice(0, MAX_DESCRIPTION) } : {}),
      // The parser falls back to the feed link, which is the student's secret: never keep that.
      // Invites can carry any URL, so only web links survive (no javascript: and friends).
      ...(r.url && r.url !== feedUrl && /^https?:\/\//i.test(r.url) ? { url: r.url.slice(0, 2000) } : {}),
    };
  });
}
