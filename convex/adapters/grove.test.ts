import { describe, expect, test } from "vitest";
import html from "../../fixtures/grove/events.html?raw";
import { hostOf } from "../lib/calendars";
import { ADAPTERS, DEFAULT_FEEDS } from "./index";
import { extractGroveEvents, parseGrove } from "./grove";

describe("grove", () => {
  const events = parseGrove(html);
  const byTitle = (t: string) => events.filter((e) => e.title === t);

  test("reads every public event occurrence from the page payload", () => {
    expect(extractGroveEvents(html)).toHaveLength(13);
    expect(events).toHaveLength(14);
    expect(events.every((e) => e.source === "grove" && e.timezone === "America/Los_Angeles" && e.location.city === "Stanford")).toBe(true);
    expect(new Set(events.map((e) => e.sourceId)).size).toBe(events.length);
  });

  test("times are Pacific, with venue and organizer", () => {
    expect(byTitle("SAC Backcountry Film Festival")).toMatchObject([
      { startsAt: "2026-12-02T19:00:00-08:00", organizer: "Stanford Alpine Club", location: { name: "EVGR C Theater" }, url: expect.stringMatching(/^https:\/\/grove\.stanford\.edu\/events\//) },
    ]);
    expect(byTitle("Weekly Ballroom Dancing Lessons (All Levels) — Fall 2026").map((e) => e.startsAt)).toEqual(["2026-12-07T19:30:00-08:00", "2026-12-14T19:30:00-08:00"]);
  });

  test("resolves Next.js $-references (shared venue lists)", () => {
    expect(byTitle("Hanukkah Menorah Celebration")[0].location.name).toBe("White Plaza - Main Stage");
    expect(byTitle("SSS Winter Break Airport Shuttles")[0].location.name).toBe("shuttle stops on the street");
  });

  test("drops non-public items and handles missing times as all-day", () => {
    const tweaked = html.replace(/\\"visibility\\":\\"public\\"/, '\\"visibility\\":\\"members\\"');
    expect(parseGrove(tweaked).length).toBeLessThan(events.length);
    const noTime = html.replace(/\\"start_time\\":\\"18:00\\"/, '\\"start_time\\":null');
    expect(parseGrove(noTime).some((e) => (e.sourceTags ?? []).includes("all-day"))).toBe(true);
  });

  test("is registered as a default feed and counts as student clubs", () => {
    expect(ADAPTERS.grove).toBeDefined();
    expect(DEFAULT_FEEDS.some((f) => f.source === "grove")).toBe(true);
    expect(hostOf({ source: "grove" })).toBe("clubs");
  });

  test("fails loudly if the page layout changes", () => {
    expect(() => parseGrove("<html></html>")).toThrow(/initialEvents/);
  });
});
