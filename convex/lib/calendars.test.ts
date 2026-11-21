import { describe, expect, test } from "vitest";
import type { Category } from "./categories";
import { checkCalendarEmail } from "./calendarEmail";
import { hostOf, themesOf } from "./calendars";

const ev = (title: string, category: Category, tags: string[] = [], source = "localist") => ({ title, category, tags, source });

describe("hostOf", () => {
  test("official feeds are Stanford, discovery feeds are nearby, the rest are clubs", () => {
    expect(hostOf({ source: "localist" })).toBe("stanford");
    expect(hostOf({ source: "gostanford" })).toBe("stanford");
    expect(hostOf({ source: "hai-events" })).toBe("stanford");
    expect(hostOf({ source: "luma-discover" })).toBe("nearby");
    expect(hostOf({ source: "eventbrite" })).toBe("nearby");
    expect(hostOf({ source: "cardinalengage" })).toBe("clubs");
    expect(hostOf({ source: "luma-cal-LO8vEyiS1bADtaM" })).toBe("clubs");
    expect(hostOf({ source: "jsonld" })).toBe("clubs");
  });
});

describe("themesOf", () => {
  test("an event can be several kinds, most specific first", () => {
    expect(themesOf(ev("Big Earth Hackathon: Wildland Fire Challenge", "talk"))).toEqual(["hackathons", "talks"]);
    expect(themesOf(ev("Founder Pitch Day #5", "other", [], "luma-discover"))).toEqual(["startups"]);
    expect(themesOf(ev("Watercolor & Mindfulness", "arts", ["visual-art", "health"]))).toEqual(["arts", "wellness"]);
    expect(themesOf(ev("Sunset yoga", "arts"))).toEqual(["arts", "wellness"]);
  });

  test("parties need a party word outside serious categories", () => {
    expect(themesOf(ev("Lavender Ball Afterparty", "other"))[0]).toBe("parties");
    expect(themesOf(ev("CCSRE Student Winter Party", "social"))).toEqual(["parties"]);
    expect(themesOf(ev("The Politics of the Party System", "talk"))).toEqual(["talks"]);
  });

  test("topic-only tags don't add a kind, and nothing else falls back to other", () => {
    expect(themesOf(ev("Lecture on AI policy", "talk", ["ai", "policy"]))).toEqual(["talks"]);
    expect(themesOf(ev("Open house", "other", ["science"]))).toEqual(["other"]);
    expect(themesOf(ev("Life hacks for finals", "workshop"))).toEqual(["workshops"]);
  });
});


describe("checkCalendarEmail", () => {
  test("accepts personal accounts, normalized", () => {
    expect(checkCalendarEmail("  Tree.Fan@Gmail.com ")).toEqual({ ok: true, email: "tree.fan@gmail.com" });
    expect(checkCalendarEmail("me@alumni.example.org")).toMatchObject({ ok: true });
  });
  test("refuses Stanford accounts and junk", () => {
    expect(checkCalendarEmail("sunet@stanford.edu")).toMatchObject({ ok: false, code: "stanford_email" });
    expect(checkCalendarEmail("sunet@cs.stanford.edu")).toMatchObject({ ok: false, code: "stanford_email" });
    expect(checkCalendarEmail("not an email")).toMatchObject({ ok: false, code: "invalid_email" });
    expect(checkCalendarEmail("me@notstanford.edu")).toMatchObject({ ok: true });
  });
});
