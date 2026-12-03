import { describe, expect, test } from "vitest";
import html from "../../fixtures/stanford-sites/cs-events.html?raw";
import { hostOf } from "../lib/calendars";
import { ADAPTERS, TIER_ADAPTERS, resolveAdapter } from "./index";
import { parseStanfordSite } from "./stanfordSites";

describe("stanford-sites (Stanford Sites event lists)", () => {
  const events = parseStanfordSite(html, "https://cs.stanford.edu/events", "Computer Science");

  test("reads the site's own events with exact times and venue", () => {
    expect(events.find((e) => e.title === "CS Community Gathering")).toMatchObject({
      source: "stanford-sites",
      startsAt: "2026-12-03T15:00:00-08:00",
      endsAt: "2026-12-03T16:00:00-08:00",
      url: "https://cs.stanford.edu/events/cs-community-gathering-0",
      organizer: "Computer Science",
      location: { online: false, name: "CoDa E119 (Educational Affairs Open Space)", city: "Stanford" },
    });
    expect(new Set(events.map((e) => e.sourceId)).size).toBe(events.length);
  });

  test("skips items that point to events.stanford.edu (Localist already has them) and filter-menu links", () => {
    expect(events.length).toBe(10);
    expect(events.every((e) => !e.url.startsWith("https://events.stanford.edu/"))).toBe(true);
    expect(events.some((e) => /^(Class\/Seminar|Other|Conference\/Symposium)$/.test(e.title))).toBe(false);
  });

  test("Zoom-only events are online", () => {
    expect(events.find((e) => e.title.startsWith("Virtual CS Commencement"))?.location.online).toBe(true);
  });

  test("generic fallback: a card with <time datetime> and a heading link", () => {
    const page = `<ul><li class="views-row"><h3><a href="/events/robotics-night">Robotics Night</a></h3>
      <time datetime="2027-01-10T18:00:00-08:00">Jan 10</time><span class="location">Packard 101</span></li>
      <li class="views-row"><h3><a href="/events/no-zone">No zone</a></h3><time datetime="2027-01-11T18:00:00">Jan 11</time></li></ul>`;
    const out = parseStanfordSite(page, "https://example.stanford.edu/events", "Example");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Robotics Night", url: "https://example.stanford.edu/events/robotics-night", location: { name: "Packard 101" } });
  });

  test("registered by source and by tier; site feeds count as Stanford", () => {
    expect(ADAPTERS["stanford-sites"]).toBeDefined();
    expect(TIER_ADAPTERS["stanford-sites"]).toBeDefined();
    expect(resolveAdapter({ source: "site:cs.stanford.edu", tier: "stanford-sites" })).toBe(ADAPTERS["stanford-sites"]);
    expect(hostOf({ source: "stanford-sites" })).toBe("stanford");
    expect(hostOf({ source: "site:energy.stanford.edu" })).toBe("stanford");
  });
});

describe("venueCoords", () => {
  test("only exact venue-name prefixes get coordinates", async () => {
    const { venueCoords } = await import("./stanfordSites");
    expect(venueCoords("Gates Computer Science Building, Room 104")).toBeDefined();
    expect(venueCoords("Somewhere near Gates")).toBeUndefined();
  });
});
