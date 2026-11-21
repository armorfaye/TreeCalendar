import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { THEMES } from "./lib/calendars";
import { hitRateLimit, requireUser } from "./lib/me";
import { correctionKind } from "./schema";

export const MAX_NOTE = 1000;
const THEME_IDS: string[] = THEMES.map((t) => t.id);

/** "Suggest a correction": wrong time, place, tags, cancelled, not a Stanford event, or other. */
export const submit = mutation({
  args: {
    eventId: v.id("events"),
    kinds: v.array(correctionKind),
    themes: v.optional(v.array(v.string())),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { eventId, kinds, themes, note }) => {
    const user = await requireUser(ctx);
    if (!(await ctx.db.get(eventId))) throw new ConvexError({ code: "not_found", message: "This event is no longer listed" });
    const text = note?.trim().slice(0, MAX_NOTE) || undefined;
    const unique = [...new Set(kinds)];
    if (unique.length === 0 && !text) throw new ConvexError({ code: "empty", message: "Pick what's wrong or add a note" });
    await hitRateLimit(ctx, user._id, "correction", 20, undefined, "You've sent a lot of corrections today. Try again tomorrow.");
    const picked = themes?.filter((t) => THEME_IDS.includes(t));
    await ctx.db.insert("corrections", {
      eventId,
      userId: user._id,
      kinds: unique,
      themes: unique.includes("tags") && picked?.length ? [...new Set(picked)] : undefined,
      note: text,
      status: "open",
      createdAt: Date.now(),
    });
    return null;
  },
});
