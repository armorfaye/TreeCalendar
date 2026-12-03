import { v } from "convex/values";
import { query } from "./_generated/server";
import { currentUser } from "./lib/me";

const HOUR = 60 * 60 * 1000;

/**
 * Events with coordinates from their source (Localist, Luma, ...), for the campus map.
 * Only events whose source gave lat/lng are returned: nothing is geocoded or guessed here.
 */
export const pins = query({
  args: { hours: v.optional(v.number()) },
  handler: async (ctx, { hours }) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const now = Date.now();
    const to = now + Math.min(hours ?? 24 * 7, 24 * 14) * HOUR;
    const rows = await ctx.db
      .query("events")
      .withIndex("by_start", (q) => q.gte("startTime", now - 12 * HOUR).lt("startTime", to))
      .take(2000);
    return rows
      .filter((e) => e.hiddenAt === undefined && e.forStudents && e.lat !== undefined && e.lng !== undefined && !e.isOnline)
      .filter((e) => (e.endTime ?? e.startTime + 2 * HOUR) > now)
      .map((e) => ({
        _id: e._id,
        title: e.title,
        startTime: e.startTime,
        endTime: e.endTime ?? null,
        allDay: e.allDay ?? false,
        venue: e.venue ?? null,
        lat: e.lat!,
        lng: e.lng!,
        category: e.category,
        freeFood: e.freeFood,
        tags: e.tags,
        url: e.url,
        organizer: e.organizer ?? null,
      }));
  },
});
