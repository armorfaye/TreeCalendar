/**
 * Usage numbers for the team: sign-ups, daily/weekly/monthly active students, and how features
 * are used. Run with `pnpm stats` (internal, so it isn't exposed to the app).
 *
 * Tracking is deliberately coarse: one row per student per day they open the app. No page views,
 * searches, or event clicks are recorded, and nothing is sent to an analytics company.
 */
import { v } from "convex/values";
import { internalQuery, mutation, type QueryCtx } from "./_generated/server";
import { currentUser } from "./lib/me";
import { TIMEZONE } from "./lib/stanford";

const DAY = 86_400_000;

export const dayKey = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);

/** The app calls this when it opens. Records that the student was active today, once per day. */
export const ping = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const day = dayKey(Date.now());
    const seen = await ctx.db
      .query("activity_days")
      .withIndex("by_user", (q) => q.eq("userId", user._id).eq("day", day))
      .unique();
    if (!seen) await ctx.db.insert("activity_days", { userId: user._id, day });
    return null;
  },
});

async function activeSince(ctx: QueryCtx, fromDay: string) {
  const rows = await ctx.db
    .query("activity_days")
    .withIndex("by_day", (q) => q.gte("day", fromDay))
    .collect();
  return new Set(rows.map((r) => r.userId)).size;
}

export const report = internalQuery({
  args: { days: v.optional(v.number()) },
  handler: async (ctx, { days = 14 }) => {
    const now = Date.now();
    const today = dayKey(now);
    const users = await ctx.db.query("users").collect();
    const since = (ms: number) => users.filter((u) => u._creationTime >= now - ms).length;

    // Daily actives for the last `days` days, oldest first.
    const fromDay = dayKey(now - (days - 1) * DAY);
    const recent = await ctx.db
      .query("activity_days")
      .withIndex("by_day", (q) => q.gte("day", fromDay))
      .collect();
    const perDay = new Map<string, number>();
    for (const r of recent) perDay.set(r.day, (perDay.get(r.day) ?? 0) + 1);
    const daily = Array.from({ length: days }, (_, i) => {
      const day = dayKey(now - (days - 1 - i) * DAY);
      return { day, active: perDay.get(day) ?? 0 };
    });

    const [saves, going, friendships, calendars, corrections] = await Promise.all([
      ctx.db.query("saves").collect(),
      ctx.db.query("going").collect(),
      ctx.db.query("friendships").collect(),
      ctx.db.query("my_calendars").collect(),
      ctx.db.query("corrections").collect(),
    ]);
    const usersWith = (rows: { userId: unknown }[]) => new Set(rows.map((r) => r.userId)).size;

    return {
      users: {
        total: users.length,
        onboarded: users.filter((u) => u.onboardedAt !== undefined).length,
        newLast7Days: since(7 * DAY),
        newLast30Days: since(30 * DAY),
      },
      active: {
        today: perDay.get(today) ?? 0,
        last7Days: await activeSince(ctx, dayKey(now - 6 * DAY)),
        last30Days: await activeSince(ctx, dayKey(now - 29 * DAY)),
      },
      daily,
      features: {
        saves: saves.length,
        savesLast7Days: saves.filter((s) => s.savedAt >= now - 7 * DAY).length,
        studentsWhoSaved: usersWith(saves),
        addedToCalendar: saves.filter((s) => s.addedToCalendarAt !== undefined).length,
        going: going.length,
        friendships: friendships.filter((f) => f.status === "accepted").length,
        studentsWithOwnCalendars: usersWith(calendars),
        ownCalendarsByKind: calendars.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.kind]: (acc[c.kind] ?? 0) + 1 }), {}),
        corrections: corrections.length,
      },
    };
  },
});
