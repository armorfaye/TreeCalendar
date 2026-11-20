import { describe, expect, test } from "vitest";
import page from "../../fixtures/localist/page.json";
import { parseLocalist, type LocalistPage } from "../adapters/localist";
import { normalizeAll } from "../normalize";
import type { CompleteFn } from "../adapters/llm/client";
import { modelEnricher, TAG_BATCH } from "./modelTagger";
import { isListingWorthShowing, rulesEnrich, type TaggerInput } from "./tagger";

const input = (title: string, description = "", sourceTags: string[] = [], sourceEventType?: string): TaggerInput => ({ title, description, sourceTags, sourceEventType });

describe("rules tagger", () => {
  test.each([
    ["Lecture/Presentation/Talk", "talk"],
    ["Performance", "arts"],
    ["Exhibition", "arts"],
    ["Workshop", "workshop"],
    ["Social Event/Reception", "social"],
    ["Athletics", "sports"],
    ["Meeting", "community"],
  ])("source type %s -> %s", (type, category) => {
    expect(rulesEnrich(input("Something", "", [type], type)).category).toBe(category);
  });

  test("falls back to the title when the source has no type", () => {
    expect(rulesEnrich(input("Stanford vs. Cal")).category).toBe("sports");
    expect(rulesEnrich(input("Career Fair: Engineering")).category).toBe("career");
    expect(rulesEnrich(input("Untitled thing")).category).toBe("other");
  });

  test("free food: provided food counts, ticketed or excluded food does not", () => {
    expect(rulesEnrich(input("Study break", "Free pizza for everyone")).freeFood).toBe(true);
    expect(rulesEnrich(input("Talk", "Lunch will be provided.")).freeFood).toBe(true);
    expect(rulesEnrich(input("Seminar", "Light refreshments.")).freeFood).toBe(true);
    expect(rulesEnrich(input("Stanford Dish Hike (Free Acai Bowls!)")).freeFood).toBe(true);
    expect(rulesEnrich(input("Seminar", "No food will be provided.")).freeFood).toBe(false);
    expect(rulesEnrich(input("Seminar", "Please bring your own lunch.")).freeFood).toBe(false);
    expect(rulesEnrich(input("Gala dinner", "Tickets are $120.")).freeFood).toBe(false);
  });

  test("audience labels decide forStudents when present", () => {
    expect(rulesEnrich(input("Talk", "", ["audience:Students"])).forStudents).toBe(true);
    expect(rulesEnrich(input("Talk", "", ["audience:Everyone"])).forStudents).toBe(true);
    expect(rulesEnrich(input("Talk", "", ["audience:Faculty", "audience:Staff"])).forStudents).toBe(false);
    expect(rulesEnrich(input("Club meeting", "All students welcome")).forStudents).toBe(true);
  });

  test("topics", () => {
    expect(rulesEnrich(input("Machine Learning Seminar")).tags).toContain("ai");
    expect(rulesEnrich(input("Climate policy panel")).tags).toEqual(expect.arrayContaining(["climate", "policy"]));
  });

  test("drops study recruitment, deadlines, and academic-calendar dates", () => {
    expect(isListingWorthShowing({ title: "A CLINICAL RESEARCH STUDY PROGRAM FOR MAJOR DEPRESSIVE DISORDER" })).toBe(false);
    expect(isListingWorthShowing({ title: "Third Autumn Quarter Bill Due for Undergraduate Students", sourceEventType: "Student Billing Dates" })).toBe(false);
    expect(isListingWorthShowing({ title: "Thanksgiving Break", sourceEventType: "Academic Dates" })).toBe(false);
    expect(isListingWorthShowing({ title: "Jazz night", sourceEventType: "Performance" })).toBe(true);
  });
});

describe("normalizeAll on the events.stanford.edu fixture", () => {
  test("keeps campus events, labels them, and keeps audiences that include students", async () => {
    const raws = parseLocalist(page as unknown as LocalistPage, "localist");
    const events = await normalizeAll(raws);
    const kept = events.filter((e) => e !== null);
    expect(kept.length).toBeGreaterThan(15);
    expect(events.find((e) => e?.title.startsWith("A CLINICAL RESEARCH"))).toBeUndefined();
    const concert = kept.find((e) => e.title.startsWith("Stanford Baroque Soloists"))!;
    expect(concert).toMatchObject({ category: "arts", isOnline: false, forStudents: true });
    expect(concert.tags).toContain("music");
    expect(concert.description).not.toMatch(/<[a-z]/i);
    expect(kept.filter((e) => e.allDay).length).toBeGreaterThan(0);
  });
});

describe("modelEnricher", () => {
  const inputs = Array.from({ length: TAG_BATCH + 2 }, (_, i) => input(`Event ${i}`, "", ["audience:Students"]));

  test("applies valid labels by index, in batches, and falls back to rules for bad fields", async () => {
    const calls: number[] = [];
    const complete: CompleteFn = async (messages) => {
      const count = (messages[1].content.match(/^#\d+ /gm) ?? []).length;
      calls.push(count);
      return JSON.stringify({
        results: [
          { i: 0, category: "social", tags: ["music", "bogus"], freeFood: true, forStudents: true },
          { i: 1, category: "not-a-category", tags: [], freeFood: false, forStudents: false },
          { i: 99, category: "talk", tags: [], freeFood: false, forStudents: true },
        ],
      });
    };
    const out = await modelEnricher(complete).enrich(inputs);
    expect(calls).toEqual([TAG_BATCH, 2]);
    expect(out[0]).toEqual({ category: "social", tags: ["music"], freeFood: true, forStudents: true });
    expect(out[1]).toEqual({ category: "other", tags: [], freeFood: false, forStudents: false });
    expect(out[2]).toEqual(rulesEnrich(inputs[2]));
    expect(out[TAG_BATCH]).toMatchObject({ category: "social", freeFood: true });
  });

  test("uses the rules when the model fails", async () => {
    const out = await modelEnricher(async () => {
      throw new Error("HTTP 500");
    }).enrich(inputs.slice(0, 2));
    expect(out).toEqual(inputs.slice(0, 2).map(rulesEnrich));
  });
});
