import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { upsertEvent } from "../lib/store";
import schema from "../schema";
import { samePlace } from "./dedupe";
import type { NormalizedEvent } from ".";

const modules = import.meta.glob(["../**/*.ts", "../**/*.js", "!../**/*.test.ts", "!../**/*.d.ts"]);
const START = Date.parse("2026-12-06T14:00:00-08:00");

const event = (source: string, title: string, venue: string | undefined, startTime = START): NormalizedEvent => ({
  title,
  description: "",
  startTime,
  timezone: "America/Los_Angeles",
  ...(venue ? { venue } : {}),
  isOnline: false,
  url: `https://${source}.example/${encodeURIComponent(title)}`,
  source,
  sourceId: `${source}:${title}:${startTime}`,
  category: "arts",
  tags: [],
  freeFood: false,
  forStudents: true,
});

async function count(...events: NormalizedEvent[]) {
  const t = convexTest(schema, modules);
  return t.run(async (ctx) => {
    for (const e of events) await upsertEvent(ctx, e);
    return (await ctx.db.query("events").collect()).length;
  });
}

describe("dedupe", () => {
  test("same title at the same minute merges even when each source spells the room differently", async () => {
    expect(await count(event("grove", "Cardinal Ballet Company's The Nutcracker", "DINKAUD"), event("email:list", "Cardinal Ballet Company's The Nutcracker", "Dinkelspiel Auditorium"))).toBe(1);
  });

  test("same room and minute merges a looser title match", async () => {
    expect(
      await count(
        event("luma", "Toy Story Screening & Live Q&A with Pixar Co-Founder Ed Catmull", "Stanford University CEMEX Auditorium"),
        event("email:list", "An Evening with Ed Catmull: Toy Story Screening + Q&A", "CEMEX Auditorium"),
      ),
    ).toBe(1);
  });

  test("different events in the same slot stay apart", async () => {
    expect(await count(event("a", "Trivia Night", "The Arbor"), event("b", "Karaoke Night", "The Arbor"))).toBe(2);
    // A loose title match needs the same start, not just the same 2-hour window.
    expect(await count(event("a", "Toy Story Screening with Ed Catmull", "CEMEX Auditorium"), event("b", "An Evening with Ed Catmull", "CEMEX Auditorium", START + 3600_000))).toBe(2);
    // Short generic titles don't merge across rooms.
    expect(await count(event("a", "Study Hall", "Green Library"), event("b", "Study Hall", "Meyer Library"))).toBe(2);
  });

  test("samePlace", () => {
    expect(samePlace("cemex auditorium", "stanford university cemex auditorium")).toBe(true);
    expect(samePlace("stanford", "stanford university cemex auditorium")).toBe(false);
    expect(samePlace("online", "online")).toBe(true);
    expect(samePlace("coho", "the coho")).toBe(true);
    expect(samePlace("oak lounge", "oak west lounge")).toBe(false);
  });
});
