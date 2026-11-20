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
