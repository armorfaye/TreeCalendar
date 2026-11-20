import { describe, expect, test } from "vitest";
import page from "../../fixtures/localist/page.json";
import type { Http } from "../lib/adapter";
import { rawEvent } from "../lib/rawEvent";
import { ALL_DAY_TAG } from "../normalize";
import { fetchLocalist, parseLocalist, type LocalistPage } from "./localist";

const fixture = page as unknown as LocalistPage;

describe("localist adapter (events.stanford.edu fixture)", () => {
  const events = parseLocalist(fixture, "localist");

  test("emits one RawEvent per instance with the contract's required fields", () => {
    expect(events).toHaveLength(25);
    for (const e of events) {
      expect(e.source).toBe("localist");
      expect(e.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
      expect(e.timezone).toBe("America/Los_Angeles");
      expect(e.url).toMatch(/^https:\/\/events\.stanford\.edu\/event\//);
      expect(Object.keys(e).every((k) => k in rawEvent.fields)).toBe(true);
    }
    expect(new Set(events.map((e) => e.sourceId)).size).toBe(events.length);
  });

  test("maps venue, coordinates, organizer, image, labels, and audience", () => {
    const tour = events.find((e) => e.title.startsWith("Public Tour"))!;
    expect(tour).toMatchObject({
      startsAt: "2026-11-20T11:30:00-08:00",
      endsAt: "2026-11-20T12:30:00-08:00",
      location: { online: false, name: "Cantor Arts Center", lat: 37.432981 },
      sourceEventType: "Tour",
    });
    expect(tour.sourceTags).toContain("audience:General Public");
    expect(tour.imageUrl).toMatch(/^https:\/\//);

    const bead = events.find((e) => e.title.startsWith("African Bead Crafting"))!;
    expect(bead.sourceTags).toEqual(expect.arrayContaining(["Social Event/Reception", "audience:Students"]));
  });

  test("marks virtual events online and all-day instances with the all-day tag", () => {
    expect(events.find((e) => e.title === "Reflect, Write, Create")!.location).toEqual({ online: true });
    const allDay = events.filter((e) => e.sourceTags?.includes(ALL_DAY_TAG));
    expect(allDay.length).toBeGreaterThan(0);
    expect(allDay.every((e) => e.startsAt.includes("T00:00:00"))).toBe(true);
  });

  test("skips private and non-live listings", () => {
    const first = fixture.events[0];
    const hidden: LocalistPage = {
      events: [
        { event: { ...first.event, private: true } },
        { event: { ...first.event, status: "canceled" } },
      ],
    };
    expect(parseLocalist(hidden, "localist")).toEqual([]);
  });

  test("walks pages until the last one, offline", async () => {
    const urls: string[] = [];
    const http: Http = {
      async text(url) {
        urls.push(url);
        const n = Number(new URL(url).searchParams.get("page"));
        return JSON.stringify({ ...fixture, page: { current: n, total: 2 } });
      },
    };
    const out = await fetchLocalist({ source: "localist", name: "x", url: "https://events.stanford.edu/api/2/events?days=21&pp=100" }, http);
    expect(urls).toEqual([
      "https://events.stanford.edu/api/2/events?days=21&pp=100&page=1",
      "https://events.stanford.edu/api/2/events?days=21&pp=100&page=2",
    ]);
    expect(out).toHaveLength(50);
  });
});
