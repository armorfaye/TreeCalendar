import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireUser } from "./lib/me";

/** "I'm going" is visible to accepted friends only. Going also saves the event. */
export const toggle = mutation({
  args: { eventId: v.id("events") },
  returns: v.boolean(),
  handler: async (ctx, { eventId }) => {
    const user = await requireUser(ctx);
    if (!(await ctx.db.get(eventId))) throw new Error("Event not found");
    const existing = await ctx.db
      .query("going")
      .withIndex("by_user_event", (q) => q.eq("userId", user._id).eq("eventId", eventId))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
      return false;
    }
    const now = Date.now();
    await ctx.db.insert("going", { userId: user._id, eventId, createdAt: now });
    const saved = await ctx.db
      .query("saves")
      .withIndex("by_user_event", (q) => q.eq("userId", user._id).eq("eventId", eventId))
      .unique();
    if (!saved) await ctx.db.insert("saves", { userId: user._id, eventId, savedAt: now });
    return true;
  },
});
