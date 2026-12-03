import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts", "!./**/*.d.ts"]);
const NOW = Date.parse("2026-12-03T09:00:00-08:00");
const DAY = 86_400_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

test("the map places events by venue name, covers all upcoming, and Explore gets every event", async () => {
  const t = convexTest(schema, modules);
  const base = { description: "", timezone: "America/Los_Angeles", url: "https://example.org/e", category: "talk" as const, tags: [], freeFood: false, forStudents: true, isOnline: false, lastSeenAt: NOW };
  const userId: Id<"users"> = await t.run(async (ctx) => {
    let i = 0;
    const add = (title: string, startTime: number, extra: Record<string, unknown> = {}) =>
      ctx.db.insert("events", { ...base, title, startTime, source: "test", sourceId: `t${i++}`, dedupeKey: `k${i}`, searchText: title, ...extra });
    await add("From source", NOW + DAY, { venue: "Somewhere", lat: 37.4, lng: -122.1 });
    await add("From venue", NOW + 2 * DAY, { venue: "Landau 351" });
    await add("Unknown venue", NOW + DAY, { venue: "The Arbor" });
    await add("Online", NOW + DAY, { venue: "Landau 351", isOnline: true });
    await add("Next month", NOW + 40 * DAY, { venue: "CoHo" });
    return ctx.db.insert("users", { email: "ada@stanford.edu", sunetId: "ada", interests: [], onboardedAt: NOW });
  });
  const me = t.withIdentity({ subject: `${userId}|s` });

  expect(await t.query(api.map.pins, {})).toBeNull(); // signed out
  const week = (await me.query(api.map.pins, { hours: 24 * 7 }))!;
  expect(week.map((p) => [p.title, p.placedAt])).toEqual([
    ["From source", null],
    ["From venue", "Landau Economics Building"],
  ]);
  const all = (await me.query(api.map.pins, { hours: 24 * 365 }))!;
  expect(all.map((p) => p.title)).toContain("Next month");

  const explore = (await me.query(api.explore.events, {}))!;
  expect(explore.map((e) => e.title).sort()).toEqual(["From source", "From venue", "Next month", "Online", "Unknown venue"]);
});
