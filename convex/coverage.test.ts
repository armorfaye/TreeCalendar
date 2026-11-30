import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "./_generated/api";
import { diagnose } from "./coverage";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts", "!./**/*.d.ts"]);
const NOW = Date.parse("2026-11-29T12:00:00-08:00");
const MIN = 60_000;
const feed = { enabled: true, intervalMinutes: 120 };
const run = (minsAgo: number, status: "ok" | "error" | "skipped_robots", rawCount: number, error?: string) => ({ startedAt: NOW - minsAgo * MIN, status, rawCount, error });

describe("diagnose", () => {
  test("healthy feed", () => expect(diagnose(feed, [run(10, "ok", 40), run(130, "ok", 38)], NOW)).toBeNull());
  test("skipped for a missing model key or robots.txt", () => {
    expect(diagnose(feed, [run(10, "ok", 0, "Skipped: set MODEL_API_KEY to read this page")], NOW)).toBe("skipped");
    expect(diagnose(feed, [run(10, "skipped_robots", 0)], NOW)).toBe("skipped");
  });
  test("empty after three runs with nothing (but not after one)", () => {
    expect(diagnose(feed, [run(10, "ok", 0), run(130, "ok", 0), run(250, "ok", 0)], NOW)).toBe("empty");
    expect(diagnose(feed, [run(10, "ok", 0), run(130, "ok", 5)], NOW)).toBeNull();
  });
  test("failing after three errors", () => expect(diagnose(feed, [run(10, "error", 0), run(130, "error", 0), run(250, "error", 0)], NOW)).toBe("failing"));
  test("stale when nothing succeeded in three intervals, or never ran", () => {
    expect(diagnose(feed, [run(400, "ok", 12)], NOW)).toBe("stale");
    expect(diagnose(feed, [], NOW)).toBe("stale");
  });
  test("disabled", () => expect(diagnose({ ...feed, enabled: false }, [], NOW)).toBe("disabled"));
});

test("report counts upcoming shown events per source and lists problem feeds first", async () => {
  const t = convexTest(schema, modules);
  const now = Date.now();
  await t.run(async (ctx) => {
    const good = await ctx.db.insert("feeds", { source: "localist", name: "Localist", url: "https://events.stanford.edu/api", enabled: true, intervalMinutes: 120 });
    const quiet = await ctx.db.insert("feeds", { source: "luma-bases", name: "BASES", url: "https://api.lu.ma/ics", enabled: true, intervalMinutes: 360 });
    await ctx.db.insert("fetch_log", { feedId: good, startedAt: now - 5 * MIN, finishedAt: now, durationMs: 1, status: "ok", rawCount: 2, insertedCount: 2 });
    for (const m of [5, 365, 725]) await ctx.db.insert("fetch_log", { feedId: quiet, startedAt: now - m * MIN, finishedAt: now, durationMs: 1, status: "ok", rawCount: 0, insertedCount: 0 });
    const base = { description: "", timezone: "America/Los_Angeles", isOnline: false, url: "https://x.test", source: "localist", category: "talk" as const, tags: [], freeFood: false, searchText: "", lastSeenAt: now };
    await ctx.db.insert("events", { ...base, title: "Shown", sourceId: "1", startTime: now + 3_600_000, forStudents: true });
    await ctx.db.insert("events", { ...base, title: "Staff only", sourceId: "2", startTime: now + 3_600_000, forStudents: false });
  });
  const r = await t.query(internal.coverage.report, {});
  expect(r.problems).toBe(1);
  expect(r.feeds.map((f) => [f.source, f.problem, f.upcomingShown])).toEqual([["luma-bases", "empty", 0], ["localist", null, 1]]);
});
