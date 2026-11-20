/// <reference types="vite/client" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import { discoverFeeds, shouldRetire } from "../lib/discover";
import { fingerprint } from "../lib/fingerprint";
import type { RawEvent } from "../lib/rawEvent";
import { FOOD_PROVIDED_TAG } from "../lib/tagger";
import schema from "../schema";
import { parseCardinalEngage } from "./cardinalengage";
import { parseEventbriteSearch } from "./eventbriteSearch";
import { parseGoStanford } from "./gostanford";
import { LUMA_CALENDAR_TAG, parseLumaDiscover } from "./lumaDiscover";

const modules = import.meta.glob("../**/*.*s");
const fixture = (...p: string[]) => readFileSync(join(__dirname, "../../fixtures", ...p), "utf8");
const hasOffset = (iso: string) => /([+-]\d{2}:\d{2}|Z)$/.test(iso);

describe("CardinalEngage RSS", () => {
  const events = parseCardinalEngage(fixture("cardinalengage", "rss.xml"));

  test("keeps public items and skips members-only ones", () => {
    expect(events).toHaveLength(4);
    expect(events.every((e) => e.source === "cardinalengage" && e.sourceId && e.title)).toBe(true);
  });

  test("reads times with offsets, the host group and food", () => {
    for (const e of events) {
      expect(hasOffset(e.startsAt)).toBe(true);
      expect(e.organizer).toBeTruthy();
      expect(e.location.name).toBeUndefined(); // "Private Location (sign in to display)" is never shown
    }
    expect(events.some((e) => e.sourceTags?.includes(FOOD_PROVIDED_TAG))).toBe(true);
  });
});

describe("Luma discover", () => {
  const events = parseLumaDiscover(JSON.parse(fixture("luma-discover", "page.json")));

  test("keeps public events on campus and drops the rest of the Bay Area", () => {
    const titles = events.map((e) => e.title);
    expect(events.every((e) => e.location.city === "Stanford" || /stanford/i.test(e.title))).toBe(true);
    expect(titles).toContain("Stanford AI Club: Demo Night");
    expect(events.some((e) => e.sourceId === "evt-private00000001")).toBe(false);
    expect(events.every((e) => e.url.startsWith("https://luma.com/"))).toBe(true);
  });

  test("tags Stanford club calendars for discovery, but not personal ones", () => {
    const club = events.find((e) => e.title === "Stanford AI Club: Demo Night")!;
    expect(club.sourceTags).toEqual([`${LUMA_CALENDAR_TAG}cal-StanfordAIClub1:Stanford AI Club`]);
    expect(events.filter((e) => e !== club).every((e) => (e.sourceTags ?? []).length === 0)).toBe(true);
  });
});

describe("Stanford Athletics", () => {
  const events = parseGoStanford(JSON.parse(fixture("gostanford", "page.json")));

  test("keeps games played at Stanford and names the sport", () => {
    expect(events.length).toBeGreaterThanOrEqual(3);
    expect(events.length).toBeLessThan(5); // the away game is dropped
    for (const e of events) {
      expect(e.title).toMatch(/ vs |: |Stanford/);
      expect(hasOffset(e.startsAt)).toBe(true);
      expect(e.sourceEventType).toBe("Athletics");
    }
  });
});

test("tournaments read as events, not opponents", () => {
  const [round] = parseGoStanford({
    data: [{ id: 9, opponent_name: "Round 3", venue_type: "home", datetime: "2027-05-12T15:00:00.000000Z", schedule: { sport: { name: "Women's Golf" } } }],
  });
  expect(round.title).toBe("Women's Golf: Round 3");
});

test("the shopping center and Stanford Ave are not campus", async () => {
  const { atStanford } = await import("../lib/geo");
  expect(atStanford({ city: "Palo Alto" }, "NM Cafe", "Breakfast with Santa")).toBe(false);
  expect(atStanford({}, "Stanford Shopping Center")).toBe(false);
  expect(atStanford({ city: "Stanford" }, "Bechtel International Center")).toBe(true);
  expect(atStanford({}, "Stanford Women in CS: Mixer")).toBe(true);
  expect(atStanford({ lat: 37.4302, lng: -122.1735 })).toBe(true);
});

describe("Eventbrite search", () => {
  test("reads the ItemList and keeps only events at Stanford", () => {
    const events = parseEventbriteSearch(fixture("eventbrite-search", "page.html"), "https://www.eventbrite.com/d/ca--stanford/all-events/");
    expect(events.length).toBeGreaterThan(0);
    expect(events.length).toBeLessThan(20);
    expect(events.every((e) => e.source === "eventbrite" && /stanford/i.test(`${e.location.city} ${e.location.name} ${e.location.address}`))).toBe(true);
  });
});

const raw = (over: Partial<RawEvent> = {}): RawEvent => ({
  source: "localist",
  sourceId: "1",
  title: "Big Talk",
  description: "RSVP at https://partiful.com/e/AbC123xyz?c=1 or https://lu.ma/stanford-ai-night. See lu.ma/discover too: https://lu.ma/discover",
  url: "https://events.stanford.edu/event/big-talk",
  startsAt: "2026-11-21T18:00:00-08:00",
  timezone: "America/Los_Angeles",
  location: { online: false },
  ...over,
});

describe("discovery", () => {
  test("finds linked event pages and Stanford Luma calendars, once each", () => {
    const feeds = discoverFeeds([
      raw(),
      raw({ sourceId: "2", sourceTags: [`${LUMA_CALENDAR_TAG}cal-abc:Stanford Women in CS`] }),
    ]);
    expect(feeds.map((f) => f.url).sort()).toEqual([
      "https://api.lu.ma/ics/get?entity=calendar&id=cal-abc",
      "https://lu.ma/stanford-ai-night",
      "https://partiful.com/e/AbC123xyz",
    ]);
    expect(feeds.find((f) => f.url.includes("cal-abc"))).toMatchObject({ tier: "ical", name: "Stanford Women in CS (Luma)" });
    expect(feeds.find((f) => f.url.includes("partiful"))).toMatchObject({ tier: "JSON-LD", source: "linked" });
  });

  test("a linked page retires once its event is over", () => {
    const now = Date.parse("2026-11-25T00:00:00Z");
    expect(shouldRetire([raw()], now)).toBe(true);
    expect(shouldRetire([raw({ startsAt: "2026-12-01T18:00:00-08:00" })], now)).toBe(false);
    expect(shouldRetire([], now)).toBe(true);
  });
});

describe("change detection", () => {
  test("fingerprint ignores key order but not content or tagger", () => {
    const a = raw();
    const reordered = Object.fromEntries(Object.entries(a).reverse()) as RawEvent;
    expect(fingerprint(reordered, "rules")).toBe(fingerprint(a, "rules"));
    expect(fingerprint(raw({ title: "Big Talk!" }), "rules")).not.toBe(fingerprint(a, "rules"));
    expect(fingerprint(a, "model")).not.toBe(fingerprint(a, "rules"));
  });

  test("a stored listing with the same hash counts as unchanged", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.run, { demo: false });
    const feedId = (await t.run((ctx) => ctx.db.query("feeds").first()))!._id;
    const a = raw();
    const b = raw({ sourceId: "2" });
    await t.mutation(internal.ingest.store, {
      feedId,
      items: [
        { raw: a, event: null, hash: fingerprint(a, "rules") },
        { raw: b, event: null, hash: "old" },
      ],
    });
    // Dropped listings (event: null) are marked gone, so mark them live again to test the hash alone.
    await t.run(async (ctx) => {
      for (const l of await ctx.db.query("raw_listings").collect()) await ctx.db.patch(l._id, { missingSince: undefined });
    });
    const result = await t.query(internal.ingest.unchangedListings, {
      items: [a, b, raw({ sourceId: "3" })].map((r) => ({ source: r.source, sourceId: r.sourceId, hash: fingerprint(r, "rules") })),
    });
    expect(result[0]).not.toBeNull();
    expect(result.slice(1)).toEqual([null, null]);
  });

  test("discovered feeds are added once and never re-enabled", async () => {
    const t = convexTest(schema, modules);
    const feeds = discoverFeeds([raw()]);
    expect(await t.mutation(internal.ingest.addDiscoveredFeeds, { from: "test", feeds })).toBe(2);
    await t.run(async (ctx) => {
      for (const f of await ctx.db.query("feeds").collect()) await ctx.db.patch(f._id, { enabled: false });
    });
    expect(await t.mutation(internal.ingest.addDiscoveredFeeds, { from: "test", feeds })).toBe(0);
    const stored = await t.run((ctx) => ctx.db.query("feeds").collect());
    expect(stored.every((f) => !f.enabled && f.discoveredFrom === "test")).toBe(true);
  });
});
