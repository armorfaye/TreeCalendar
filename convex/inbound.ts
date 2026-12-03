/**
 * Events from email, two ways:
 *
 * 1. Personal forwarding address (`cal-xxxxxxxxxxxx@<INBOUND_EMAIL_DOMAIN>`). A student forwards
 *    club emails, or sets an Outlook rule to. Events go into their own private calendar (a
 *    my_calendars row of kind "email"), visible only to them, like any other calendar they add.
 *
 * 2. Public mailing lists (`events@<INBOUND_EMAIL_DOMAIN>`, subscribed to open lists such as
 *    lists.stanford.edu club lists or newsletters). Only lists we've added with `addList` are
 *    read; anything else sent there is dropped. Their events are public, like a scraped source.
 *    Only add lists anyone can join: members-only lists would break the "no private events" rule.
 *
 * The mail provider POSTs each message to /inbound-email with `Authorization: Bearer
 * <INBOUND_EMAIL_SECRET>`. The email is read once and thrown away; only extracted events are kept.
 * Extraction needs MODEL_API_KEY.
 */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction, internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx } from "./_generated/server";
import { modelClientFromEnv, modelConfigured } from "./adapters/llm/adapter";
import { emailEventUrl, extractFromEmail } from "./adapters/llm/email";
import { enricherFromEnv } from "./ingest";
import { fingerprint, hash53 } from "./lib/fingerprint";
import { emailAsHtml, failedAuthentication, isInboxToken, listAddresses, listPage, localPartAt, newInboxToken, parseInbound, type InboundEmail } from "./lib/inboundEmail";
import { hitRateLimit, requireUser } from "./lib/me";
import { rawEvent, type RawEvent } from "./lib/rawEvent";
import { TIMEZONE } from "./lib/stanford";
import { ALL_DAY_TAG, normalizeAll } from "./normalize";
import { MAX_CALENDARS, MAX_EVENTS_PER_CALENDAR } from "./myCalendars";

declare const process: { env: Record<string, string | undefined> };

const DAY = 86_400_000;
export const EMAIL_TIER = "email";
export const PUBLIC_LOCAL_PART = "events";
/** Email calendars never come due for fetching. */
export const NEVER = Number.MAX_SAFE_INTEGER;
const MAX_EMAILS_PER_DAY = 60;
const MAX_BODY_BYTES = 1024 * 1024;
const LIST_INTERVAL_MINUTES = 7 * 24 * 60;

export const inboundDomain = () => process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase() || null;

// ---------------------------------------------------------------------------------------------
// Personal forwarding address

/** Whether this server can receive email, and the student's address if they have one. */
export const forwarding = query({
  args: {},
  handler: async () => ({ available: !!inboundDomain(), modelReady: modelConfigured() }),
});

/** Creates (or returns) the student's private forwarding address. */
export const createForwardingAddress = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const domain = inboundDomain();
    if (!domain) throw new ConvexError({ code: "unavailable", message: "Email forwarding isn't set up on this server yet" });
    const mine = await ctx.db
      .query("my_calendars")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const existing = mine.find((c) => c.kind === "email");
    if (existing) return existing.host;
    if (mine.length >= MAX_CALENDARS) throw new ConvexError({ code: "too_many", message: `You can add up to ${MAX_CALENDARS} calendars` });
    await hitRateLimit(ctx, user._id, "forwarding_address", 5, DAY, "Too many new addresses today. Try again tomorrow.");
    const token = newInboxToken();
    const address = `${token}@${domain}`;
    await ctx.db.insert("my_calendars", {
      userId: user._id,
      name: "Forwarded emails",
      url: `mailto:${address}`,
      host: address,
      kind: "email",
      inboxToken: token,
      createdAt: Date.now(),
      nextFetchAt: NEVER,
      eventCount: 0,
    });
    return address;
  },
});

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

/** Where an email goes: a student's forwarding calendar, an allowed public list, or nowhere. */
export const route = internalQuery({
  args: { localParts: v.array(v.string()), senders: v.array(v.string()) },
  handler: async (ctx, { localParts, senders }) => {
    for (const local of localParts) {
      if (!isInboxToken(local)) continue;
      const cal = await ctx.db
        .query("my_calendars")
        .withIndex("by_inboxToken", (q) => q.eq("inboxToken", local))
        .unique();
      if (cal) return { kind: "personal" as const, calendarId: cal._id, userId: cal.userId };
    }
    if (!localParts.includes(PUBLIC_LOCAL_PART)) return null;
    for (const address of senders) {
      const feed = await ctx.db
        .query("feeds")
        .withIndex("by_url", (q) => q.eq("url", `mailto:${address}`))
        .first();
      if (feed && feed.enabled && feed.tier === EMAIL_TIER) return { kind: "list" as const, feedId: feed._id, source: feed.source, address };
    }
    return null;
  },
});

/** Counts the email against the student's daily limit. False when over it. */
export const admitPersonal = internalMutation({
  args: { calendarId: v.id("my_calendars"), userId: v.id("users") },
  returns: v.boolean(),
  handler: async (ctx, { calendarId, userId }) => {
    try {
      await hitRateLimit(ctx, userId, "forwarded_email", MAX_EMAILS_PER_DAY, DAY);
      return true;
    } catch {
      await ctx.db.patch(calendarId, { lastError: `More than ${MAX_EMAILS_PER_DAY} emails today; the rest are skipped until tomorrow` });
      return false;
    }
  },
});

/** Adds or updates events from one forwarded email. A re-sent announcement updates, not duplicates. */
export const addPersonalEvents = internalMutation({
  args: { calendarId: v.id("my_calendars"), events: v.array(myEventInput), error: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { calendarId, events, error }) => {
    const cal = await ctx.db.get(calendarId);
    if (!cal || cal.kind !== "email") return null;
    const now = Date.now();
    if (error !== undefined) {
      await ctx.db.patch(cal._id, { lastError: error.slice(0, 300) });
      return null;
    }
    for (const e of events) {
      const row = { ...e, userId: cal.userId, calendarId: cal._id };
      const old = await ctx.db
        .query("my_events")
        .withIndex("by_calendar", (q) => q.eq("calendarId", cal._id).eq("uid", e.uid))
        .unique();
      if (old) await ctx.db.replace(old._id, row);
      else await ctx.db.insert("my_events", row);
    }
    let all = await ctx.db
      .query("my_events")
      .withIndex("by_calendar", (q) => q.eq("calendarId", cal._id))
      .collect();
    if (all.length > MAX_EVENTS_PER_CALENDAR) {
      all.sort((a, b) => a.startTime - b.startTime);
      for (const old of all.slice(0, all.length - MAX_EVENTS_PER_CALENDAR)) await ctx.db.delete(old._id);
      all = all.slice(-MAX_EVENTS_PER_CALENDAR);
    }
    await ctx.db.patch(cal._id, {
      lastFetchedAt: now,
      eventCount: all.length,
      lastError: events.length ? undefined : "The last email had no event with a date in it",
    });
    return null;
  },
});

/** Turns extracted events into the student's private calendar rows. */
export function toForwardedEvents(raws: RawEvent[], now: number): MyEventInput[] {
  return raws.flatMap((r) => {
    const startTime = Date.parse(r.startsAt);
    if (!Number.isFinite(startTime)) return [];
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(r.startsAt);
    const endTime = r.endsAt ? Math.max(Date.parse(r.endsAt), startTime) : startTime + (dateOnly ? DAY : 3_600_000);
    if (endTime < now - DAY) return []; // already over
    const location = r.location.address ?? r.location.name;
    const url = emailEventUrl(r);
    return [
      {
        uid: hash53(`${r.title.trim().toLowerCase()}|${r.startsAt}`),
        title: r.title.slice(0, 300),
        startTime,
        endTime,
        allDay: dateOnly,
        timezone: r.timezone,
        ...(location ? { location: location.slice(0, 300) } : {}),
        isOnline: r.location.online,
        ...(r.description ? { description: r.description.slice(0, 2000) } : {}),
        ...(url ? { url: url.slice(0, 2000) } : {}),
      },
    ];
  });
}

/** Extracted events as public listings of a mailing-list source. */
export function toListRaws(raws: RawEvent[], source: string, address: string, now: number): RawEvent[] {
  return raws.flatMap((r) => {
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(r.startsAt);
    const end = Date.parse(r.endsAt ?? r.startsAt) + (dateOnly && !r.endsAt ? DAY : 0);
    if (!Number.isFinite(end) || end < now - DAY) return [];
    return [
      {
        ...r,
        source,
        sourceId: `${source}#${hash53(`${r.title.trim().toLowerCase()}|${r.startsAt}`)}`,
        url: emailEventUrl(r) ?? listPage(address),
        location: r.location.online ? r.location : { city: "Stanford", region: "CA", ...r.location },
        sourceTags: [...(r.sourceTags ?? []), "via-email", ...(dateOnly ? [ALL_DAY_TAG] : [])],
      },
    ];
  });
}

// ---------------------------------------------------------------------------------------------
// Public mailing lists (admin: `pnpm email:add-list '{"address": "...", "name": "..."}'`)

export const addList = internalMutation({
  args: { address: v.string(), name: v.string() },
  returns: v.id("feeds"),
  handler: async (ctx, { address, name }) => {
    const clean = address.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(clean)) throw new Error(`Not an email address: ${address}`);
    const url = `mailto:${clean}`;
    const existing = await ctx.db
      .query("feeds")
      .withIndex("by_url", (q) => q.eq("url", url))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { name, enabled: true });
      return existing._id;
    }
    return ctx.db.insert("feeds", { source: `email:${clean}`, name, url, enabled: true, tier: EMAIL_TIER, intervalMinutes: LIST_INTERVAL_MINUTES, nextFetchAt: NEVER });
  },
});

/** Stops reading a list. With `deleteEvents`, also removes events only that list had listed. */
export const removeList = internalMutation({
  args: { address: v.string(), deleteEvents: v.optional(v.boolean()) },
  returns: v.object({ removed: v.boolean(), deletedEvents: v.number() }),
  handler: async (ctx, { address, deleteEvents }) => {
    const feed = await ctx.db
      .query("feeds")
      .withIndex("by_url", (q) => q.eq("url", `mailto:${address.trim().toLowerCase()}`))
      .first();
    if (!feed || feed.tier !== EMAIL_TIER) return { removed: false, deletedEvents: 0 };
    await ctx.db.patch(feed._id, { enabled: false });
    let deletedEvents = 0;
    if (deleteEvents) {
      const listings = await ctx.db
        .query("raw_listings")
        .withIndex("by_source_sourceId", (q) => q.eq("source", feed.source))
        .collect();
      for (const listing of listings) {
        const events = await ctx.db
          .query("events")
          .withIndex("by_source_sourceId", (q) => q.eq("source", listing.source).eq("sourceId", listing.sourceId))
          .collect();
        // Events another source also lists stay; they just lose nothing visible.
        for (const e of events) {
          if ((e.sources?.length ?? 1) > 1) continue;
          await ctx.db.delete(e._id);
          deletedEvents++;
        }
        await ctx.db.delete(listing._id);
      }
    }
    return { removed: true, deletedEvents };
  },
});

// ---------------------------------------------------------------------------------------------
// Webhook

const ok = (note: string) => new Response(note, { status: 200 });

/** Constant-time compare, so the secret can't be guessed a character at a time. */
function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const receive = httpAction(async (ctx, request) => {
  const secret = process.env.INBOUND_EMAIL_SECRET;
  const domain = inboundDomain();
  if (!secret || !domain) return new Response("Inbound email is not configured", { status: 503 });
  const auth = request.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : (new URL(request.url).searchParams.get("token") ?? "");
  if (!sameSecret(given, secret)) return new Response("Unauthorized", { status: 401 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return ok("too large; dropped");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Expected JSON", { status: 400 });
  }
  const email = parseInbound(body, Date.now());
  // Unknown or malformed mail is answered 200 so the provider doesn't keep retrying it.
  if (!email) return ok("no recipient or body; dropped");
  const target = await ctx.runQuery(internal.inbound.route, { localParts: localPartAt(email, domain), senders: listAddresses(email) });
  if (!target) return ok("no matching inbox; dropped");

  if (target.kind === "personal") {
    if (!(await ctx.runMutation(internal.inbound.admitPersonal, { calendarId: target.calendarId, userId: target.userId }))) return ok("over daily limit");
    if (!modelConfigured()) {
      await ctx.runMutation(internal.inbound.addPersonalEvents, { calendarId: target.calendarId, events: [], error: "Reading emails isn't turned on yet on this server" });
      return ok("model not configured");
    }
    const result = await extract(email);
    await ctx.runMutation(
      internal.inbound.addPersonalEvents,
      "error" in result ? { calendarId: target.calendarId, events: [], error: "Couldn't read events from that email" } : { calendarId: target.calendarId, events: toForwardedEvents(result.events, Date.now()) },
    );
    return ok("ok");
  }

  // Public list: a forged list email would reach everyone, so failed SPF/DMARC is dropped.
  const startedAt = Date.now();
  const log = (args: { status: "ok" | "error"; rawCount: number; insertedCount: number; error?: string }) =>
    ctx.runMutation(internal.ingest.logFetch, { feedId: target.feedId, startedAt, ...args });
  if (failedAuthentication(email)) {
    await log({ status: "error", rawCount: 0, insertedCount: 0, error: "Dropped an email that failed SPF/DMARC" });
    return ok("failed authentication");
  }
  if (!modelConfigured()) {
    await log({ status: "ok", rawCount: 0, insertedCount: 0, error: "Skipped: set MODEL_API_KEY to read list emails" });
    return ok("model not configured");
  }
  const result = await extract(email);
  if ("error" in result) {
    await log({ status: "error", rawCount: 0, insertedCount: 0, error: result.error.slice(0, 300) });
    return ok("extraction failed");
  }
  await storeListEvents(ctx, target, result.events, startedAt);
  return ok("ok");
});

/** Normalizes a list's extracted events and stores them as public listings of that list's feed. */
async function storeListEvents(ctx: ActionCtx, target: { feedId: Id<"feeds">; source: string; address: string }, extracted: RawEvent[], startedAt: number) {
  const raws = toListRaws(extracted, target.source, target.address, Date.now());
  const tagger = modelConfigured() ? "model" : "rules";
  const events = await normalizeAll(raws, enricherFromEnv());
  const items = raws.map((r, i) => ({ raw: r, event: events[i], hash: fingerprint(r, tagger) }));
  if (items.length) await ctx.runMutation(internal.ingest.store, { feedId: target.feedId, items });
  const kept = events.filter(Boolean).length;
  await ctx.runMutation(internal.ingest.logFetch, { feedId: target.feedId, startedAt, status: "ok", rawCount: raws.length, insertedCount: kept });
  return { received: extracted.length, stored: raws.length, kept };
}

/**
 * Admin: imports events already pulled out of a list email (e.g. by hand, or a past issue of a
 * newsletter) for an allowed list. Same path as a received email, minus the model call.
 * `pnpm convex run inbound:importListEvents '{"address": "...", "events": [...]}'`
 */
export const importListEvents = internalAction({
  args: { address: v.string(), events: v.array(rawEvent) },
  returns: v.object({ received: v.number(), stored: v.number(), kept: v.number() }),
  handler: async (ctx, { address, events }): Promise<{ received: number; stored: number; kept: number }> => {
    const clean = address.trim().toLowerCase();
    const target: { kind: "personal" } | { kind: "list"; feedId: Id<"feeds">; source: string; address: string } | null = await ctx.runQuery(internal.inbound.route, { localParts: [PUBLIC_LOCAL_PART], senders: [clean] });
    if (!target || target.kind !== "list") throw new Error(`${clean} isn't an allowed list; add it with inbound:addList first`);
    return storeListEvents(ctx, target, events, Date.now());
  },
});

function extract(email: InboundEmail) {
  return extractFromEmail({ html: emailAsHtml(email), sentAt: email.sentAt, complete: modelClientFromEnv(), timeZone: TIMEZONE });
}
