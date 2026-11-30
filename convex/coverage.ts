/**
 * Source health: which feeds are producing events and which have quietly stopped.
 * Run with `pnpm coverage` (internal, so it isn't exposed to the app).
 */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const COVERAGE_DAYS = 14;
const RECENT_RUNS = 5;

export type Problem = "skipped" | "failing" | "empty" | "stale" | "disabled" | null;

type Run = Pick<Doc<"fetch_log">, "status" | "rawCount" | "error" | "startedAt">;

/**
 * - skipped: the feed ran but was skipped on purpose (e.g. no MODEL_API_KEY, robots.txt).
 * - failing: the last 3 runs all errored.
 * - empty: the last 3 runs succeeded with 0 listings (a feed that went quiet, like an emptied Luma calendar).
 * - stale: no successful run in 3 intervals (cron not reaching it).
 */
export function diagnose(feed: Pick<Doc<"feeds">, "enabled" | "intervalMinutes" | "discoveredFrom">, runs: Run[], now: number): Problem {
  if (!feed.enabled) return "disabled";
  const recent = [...runs].sort((a, b) => b.startedAt - a.startedAt);
  const last = recent[0];
  if (!last) return "stale";
  if (last.status === "skipped_robots" || /^skipped\b/i.test(last.error ?? "")) return "skipped";
  const last3 = recent.slice(0, 3);
  if (last3.length === 3 && last3.every((r) => r.status === "error")) return "failing";
  if (last3.length === 3 && last3.every((r) => r.status === "ok" && r.rawCount === 0)) return "empty";
  const lastOk = recent.find((r) => r.status === "ok");
  if (!lastOk || now - lastOk.startedAt > 3 * feed.intervalMinutes * MINUTE) return "stale";
  return null;
}

export const report = internalQuery({
  args: { includeDiscovered: v.optional(v.boolean()) },
  handler: async (ctx, { includeDiscovered }) => {
    const now = Date.now();
    const feeds = (await ctx.db.query("feeds").collect()).filter((f) => includeDiscovered || !f.discoveredFrom);
    const upcoming = await ctx.db
      .query("events")
      .withIndex("by_start", (q) => q.gte("startTime", now).lt("startTime", now + COVERAGE_DAYS * DAY))
      .take(8000);
    const shown = new Map<string, number>();
    for (const e of upcoming) if (e.forStudents && e.hiddenAt === undefined) shown.set(e.source, (shown.get(e.source) ?? 0) + 1);

    const rows = await Promise.all(
      feeds.map(async (f) => {
        const runs = await ctx.db
          .query("fetch_log")
          .withIndex("by_feed", (q) => q.eq("feedId", f._id))
          .order("desc")
          .take(RECENT_RUNS);
        return {
          source: f.source,
          name: f.name,
          problem: diagnose(f, runs, now),
          upcomingShown: shown.get(f.source) ?? 0,
          lastRaw: runs[0]?.rawCount ?? null,
          lastError: runs[0]?.error ?? null,
          lastRunAt: runs[0] ? new Date(runs[0].startedAt).toISOString() : null,
        };
      }),
    );
    rows.sort((a, b) => Number(b.problem !== null) - Number(a.problem !== null) || a.upcomingShown - b.upcomingShown);
    return {
      days: COVERAGE_DAYS,
      totalShown: [...shown.values()].reduce((a, b) => a + b, 0),
      problems: rows.filter((r) => r.problem && r.problem !== "disabled").length,
      feeds: rows,
    };
  },
});
