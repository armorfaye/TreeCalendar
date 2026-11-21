import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { card } from "./events";
import { friendsGoingMap } from "./lib/friends";
import { currentUser, requireUser } from "./lib/me";
import { endOf } from "./lib/when";

export const toggle = mutation({
  args: { eventId: v.id("events") },
  returns: v.boolean(),
  handler: async (ctx, { eventId }) => {
    const user = await requireUser(ctx);
    if (!(await ctx.db.get(eventId))) throw new Error("Event not found");
    const existing = await ctx.db
      .query("saves")
      .withIndex("by_user_event", (q) => q.eq("userId", user._id).eq("eventId", eventId))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      return false;
    }
    await ctx.db.insert("saves", { userId: user._id, eventId, savedAt: Date.now() });
    return true;
  },
});

/** Saved events, upcoming first, then the most recent past ones. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const rows = await ctx.db
      .query("saves")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(200);
    const friends = await friendsGoingMap(ctx, user._id);
    const now = Date.now();
    const events = (await Promise.all(rows.map((r) => ctx.db.get(r.eventId)))).filter((e) => e !== null && e.hiddenAt === undefined);
    const upcoming = events.filter((e) => endOf(e!) >= now).sort((a, b) => a!.startTime - b!.startTime);
    const past = events.filter((e) => endOf(e!) < now).sort((a, b) => b!.startTime - a!.startTime);
    const toCard = (e: NonNullable<(typeof events)[number]>) => card(e, { saved: true, friendsGoing: friends.get(e._id) ?? [] });
    return { upcoming: upcoming.map((e) => toCard(e!)), past: past.slice(0, 20).map((e) => toCard(e!)) };
  },
});

/** Most events one export file holds. */
export const MAX_EXPORT = 200;

/**
 * Marks events as sent to the student's own calendar, saving any that weren't saved yet:
 * if it's going in your calendar, you probably want it in TreeCalendar too.
 */
export const markAdded = mutation({
  args: { eventIds: v.array(v.id("events")) },
  returns: v.number(),
  handler: async (ctx, { eventIds }) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    let count = 0;
    for (const eventId of [...new Set(eventIds)].slice(0, MAX_EXPORT)) {
      if (!(await ctx.db.get(eventId))) continue;
      const existing = await ctx.db
        .query("saves")
        .withIndex("by_user_event", (q) => q.eq("userId", user._id).eq("eventId", eventId))
        .unique();
      if (existing) await ctx.db.patch(existing._id, { addedToCalendarAt: now });
      else await ctx.db.insert("saves", { userId: user._id, eventId, savedAt: now, addedToCalendarAt: now });
      count++;
    }
    return count;
  },
});

/**
 * Upcoming saved events with what a calendar file needs. `fresh` lists the ones never sent to
 * the student's calendar; `all` is every upcoming saved event (for "export everything again").
 */
export const exportable = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const now = Date.now();
    const rows = await ctx.db
      .query("saves")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(500);
    const out = [];
    for (const row of rows) {
      const e = await ctx.db.get(row.eventId);
      if (!e || e.hiddenAt !== undefined || endOf(e) < now) continue;
      out.push({
        _id: e._id,
        title: e.title,
        startTime: e.startTime,
        endTime: endOf(e),
        allDay: e.allDay ?? false,
        timezone: e.timezone,
        venue: e.venue,
        address: e.address,
        isOnline: e.isOnline,
        url: e.url,
        description: e.description,
        added: row.addedToCalendarAt !== undefined,
      });
    }
    out.sort((a, b) => a.startTime - b.startTime);
    const all = out.slice(0, MAX_EXPORT);
    return { all, fresh: all.filter((e) => !e.added) };
  },
});
