import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts", "!./**/*.d.ts"]);
/** Friday 2026-11-20, 9:00 Pacific. */
const NOW = Date.parse("2026-11-20T09:00:00-08:00");
const codeOf = (promise: Promise<unknown>) => promise.then(() => "ok", (e: { data?: { code?: string } }) => e.data?.code ?? String(e));

async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.run, {});
  const as = async (sunetId: string, name: string, interests: string[] = []) => {
    const userId: Id<"users"> = await t.run((ctx) =>
      ctx.db.insert("users", { email: `${sunetId}@stanford.edu`, sunetId, name, interests, onboardedAt: NOW }),
    );
    return { userId, client: t.withIdentity({ subject: `${userId}|session-${sunetId}` }) };
  };
  return { t, as };
}

describe("backend", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  test("signed-out callers get nothing and can't write", async () => {
    const { t } = await setup();
    expect(await t.query(api.users.me, {})).toBeNull();
    expect(await t.query(api.events.feed, { filter: { when: "today" } })).toBeNull();
    const [event] = await t.run((ctx) => ctx.db.query("events").take(1));
    expect(await codeOf(t.mutation(api.saves.toggle, { eventId: event._id }))).toBe("signed_out");
  });

  test("feed filters by window, category, free food, and search; For You ranks interests first", async () => {
    const { as } = await setup();
    const { client } = await as("jdoe", "Jane Doe", ["climate"]);
    const today = (await client.query(api.events.feed, { filter: { when: "today" } }))!;
    expect(today.map((e) => e.title)).toEqual(["AI Safety Reading Group", "Study Break: Boba & Board Games", "Stanford Jazz Orchestra Fall Concert"]);

    const food = (await client.query(api.events.feed, { filter: { when: "week", freeFood: true } }))!;
    expect(food.map((e) => e.title)).toEqual(expect.arrayContaining(["Study Break: Boba & Board Games", "Diwali Celebration", "Founders Lunch: Building in Public"]));
    expect(food.every((e) => e.freeFood)).toBe(true);

    const arts = (await client.query(api.events.feed, { filter: { when: "week", category: "arts" } }))!;
    expect(arts.every((e) => e.category === "arts")).toBe(true);

    const search = (await client.query(api.events.feed, { filter: { when: "week", search: "Diwali" } }))!;
    expect(search.map((e) => e.title)).toEqual(["Diwali Celebration"]);

    const forYou = (await client.query(api.events.feed, { filter: { when: "week", forYou: true } }))!;
    expect(forYou[0].title).toBe("Climate Policy Seminar: Grid Decarbonization");
    expect(forYou[0].matched).toEqual(["climate"]);
  });

  test("all-day listings sort after timed events and daily repeats collapse to the next one", async () => {
    const { t, as } = await setup();
    const { client } = await as("jdoe", "Jane Doe");
    const midnight = Date.parse("2026-11-20T00:00:00-08:00");
    const exhibit = (day: number) => ({
      title: "Rodin Sculpture Exhibit",
      description: "",
      startTime: midnight + day * 86_400_000,
      allDay: true,
      timezone: "America/Los_Angeles",
      venue: "Cantor Arts Center",
      isOnline: false,
      url: `https://events.stanford.edu/event/rodin?d=${day}`,
      source: "localist",
      sourceId: `rodin-${day}`,
      category: "arts" as const,
      tags: [],
      freeFood: false,
      forStudents: true,
      searchText: "Rodin Sculpture Exhibit",
      lastSeenAt: NOW,
    });
    await t.run(async (ctx) => {
      for (const day of [0, 1, 2]) await ctx.db.insert("events", exhibit(day));
    });
    const today = (await client.query(api.events.feed, { filter: { when: "today" } }))!;
    expect(today.at(-1)!.title).toBe("Rodin Sculpture Exhibit");
    expect(today[0].title).toBe("AI Safety Reading Group");
    const week = (await client.query(api.events.feed, { filter: { when: "week" } }))!;
    expect(week.filter((e) => e.title === "Rodin Sculpture Exhibit")).toHaveLength(1);
  });

  test("onboarding stores only known interests", async () => {
    const { as } = await setup();
    const { client } = await as("jdoe", "Jane Doe");
    await client.mutation(api.users.setInterests, { interests: ["ai", "music", "not-real", "ai"] });
    expect(await client.query(api.users.me, {})).toMatchObject({ sunetId: "jdoe", interests: ["ai", "music"], onboarded: true });
  });

  test("save, going (which also saves), and the saved list", async () => {
    const { as } = await setup();
    const { client } = await as("jdoe", "Jane Doe");
    const [jazz, diwali] = (await client.query(api.events.feed, { filter: { when: "week", search: "Jazz Diwali" } }))!;
    expect(await client.mutation(api.saves.toggle, { eventId: jazz._id })).toBe(true);
    expect(await client.mutation(api.going.toggle, { eventId: diwali._id })).toBe(true);
    const saved = (await client.query(api.saves.list, {}))!;
    expect(saved.upcoming.map((e) => e.title)).toEqual(["Stanford Jazz Orchestra Fall Concert", "Diwali Celebration"]);
    expect(await client.query(api.events.get, { id: diwali._id })).toMatchObject({ going: true, saved: true, goingCount: 1 });
    expect(await client.mutation(api.saves.toggle, { eventId: jazz._id })).toBe(false);
  });

  test("friends by SUNet ID; only friends see who's going", async () => {
    const { as } = await setup();
    const jane = await as("jdoe", "Jane Doe");
    const sam = await as("ssmith", "Sam Smith");
    const pat = await as("pat", "Pat Lee");
    const [diwali] = (await jane.client.query(api.events.feed, { filter: { when: "week", search: "Diwali" } }))!;
    await sam.client.mutation(api.going.toggle, { eventId: diwali._id });

    expect(await codeOf(jane.client.mutation(api.friends.request, { sunetId: "nobody" }))).toBe("not_found");
    expect(await codeOf(jane.client.mutation(api.friends.request, { sunetId: "jdoe" }))).toBe("self");
    expect(await jane.client.mutation(api.friends.request, { sunetId: "SSmith@stanford.edu" })).toBe("pending");
    expect((await jane.client.query(api.events.get, { id: diwali._id }))!.friendsGoing).toEqual([]);

    const incoming = (await sam.client.query(api.friends.list, {}))!.incoming;
    expect(incoming.map((r) => r.sunetId)).toEqual(["jdoe"]);
    await sam.client.mutation(api.friends.respond, { requestId: incoming[0].requestId, accept: true });

    expect((await jane.client.query(api.events.get, { id: diwali._id }))!.friendsGoing).toEqual(["Sam"]);
    const feed = (await jane.client.query(api.events.feed, { filter: { when: "week", search: "Diwali" } }))!;
    expect(feed[0].friendsGoing).toEqual(["Sam"]);
    expect((await pat.client.query(api.events.get, { id: diwali._id }))!.friendsGoing).toEqual([]);

    await jane.client.mutation(api.friends.remove, { userId: sam.userId });
    expect((await jane.client.query(api.friends.list, {}))!.friends).toEqual([]);
  });

  test("deleteAccount removes the student's rows", async () => {
    const { t, as } = await setup();
    const jane = await as("jdoe", "Jane Doe");
    const sam = await as("ssmith", "Sam Smith");
    const [event] = (await jane.client.query(api.events.feed, { filter: { when: "week" } }))!;
    await jane.client.mutation(api.going.toggle, { eventId: event._id });
    await jane.client.mutation(api.friends.request, { sunetId: "ssmith" });
    await jane.client.mutation(api.users.deleteAccount, {});
    const left = await t.run(async (ctx) => ({
      user: await ctx.db.get(jane.userId),
      saves: await ctx.db.query("saves").collect(),
      going: await ctx.db.query("going").collect(),
      friendships: await ctx.db.query("friendships").collect(),
    }));
    expect(left).toEqual({ user: null, saves: [], going: [], friendships: [] });
    expect(await sam.client.query(api.friends.list, {})).toEqual({ friends: [], incoming: [], outgoing: [] });
  });

  test("ask falls back to the rules parser without a model key", async () => {
    const { as } = await setup();
    const { client } = await as("jdoe", "Jane Doe");
    expect(await client.action(api.ask.parse, { text: "free food tonight" })).toEqual({ when: "tonight", freeFood: true, by: "rules" });
  });
});
