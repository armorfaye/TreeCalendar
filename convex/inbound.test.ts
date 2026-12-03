import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import list from "../fixtures/email/list-announcement.json";
import modelOutput from "../fixtures/email/model-output.json";
import forward from "../fixtures/email/postmark-forward.json";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts", "!./**/*.d.ts"]);
/** Friday 2026-11-20, 9:00 Pacific. */
const NOW = Date.parse("2026-11-20T09:00:00-08:00");
const SECRET = "test-secret-123";
const DOMAIN = "in.example.test";

/** Stands in for the model: event extraction gets the fixture, anything else (tagging) fails, so rules tag. */
function stubModel() {
  const model = vi.fn(async (_url: string, init?: { body?: string }) => {
    const body = JSON.parse(init?.body ?? "{}") as { response_format?: { json_schema?: { name?: string } } };
    if (body.response_format?.json_schema?.name !== "events") return new Response("no", { status: 500 });
    return Response.json({ choices: [{ message: { content: JSON.stringify(modelOutput) } }] });
  });
  vi.stubGlobal("fetch", model);
  return model;
}

async function setup() {
  const t = convexTest(schema, modules);
  const as = async (sunetId: string) => {
    const userId: Id<"users"> = await t.run((ctx) => ctx.db.insert("users", { email: `${sunetId}@stanford.edu`, sunetId, interests: [], onboardedAt: NOW }));
    return { userId, client: t.withIdentity({ subject: `${userId}|session-${sunetId}` }) };
  };
  const post = (body: unknown, secret = SECRET) =>
    t.fetch("/inbound-email", { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { t, as, post };
}

const forwardTo = (address: string) => ({ ...forward, To: address, OriginalRecipient: address });

describe("inbound email", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.stubEnv("INBOUND_EMAIL_DOMAIN", DOMAIN);
    vi.stubEnv("INBOUND_EMAIL_SECRET", SECRET);
    vi.stubEnv("MODEL_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test("the webhook needs the shared secret", async () => {
    const { post } = await setup();
    expect((await post(list, "wrong")).status).toBe(401);
    vi.stubEnv("INBOUND_EMAIL_SECRET", "");
    expect((await post(list)).status).toBe(503);
  });

  test("a forwarded email lands in the student's own calendar, once, and nobody else's", async () => {
    const { t, as, post } = await setup();
    stubModel();
    const me = await as("ada");
    const other = await as("bob");
    expect(await me.client.query(api.inbound.forwarding, {})).toEqual({ available: true, modelReady: true });

    const address = await me.client.mutation(api.inbound.createForwardingAddress, {});
    expect(address).toMatch(/^cal-[a-z2-9]{12}@in\.example\.test$/);
    expect(await me.client.mutation(api.inbound.createForwardingAddress, {})).toBe(address);
    const [cal] = (await me.client.query(api.myCalendars.list, {}))!;
    expect(cal).toMatchObject({ kind: "email", host: address, syncing: false, eventCount: 0 });

    expect((await post(forwardTo(address))).status).toBe(200);
    expect((await post(forwardTo(address))).status).toBe(200); // re-forwarded: updates, no duplicate

    const range = { from: NOW, to: NOW + 30 * 86_400_000 };
    const mine = (await me.client.query(api.myCalendars.range, range))!;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      title: "Winter Showcase",
      startTime: Date.parse("2026-12-04T19:00:00-08:00"),
      endTime: Date.parse("2026-12-04T20:00:00-08:00"),
      venue: "Roble Gym Studio 1",
      url: "https://example.org/dance/winter-showcase",
    });
    expect(await other.client.query(api.myCalendars.range, range)).toEqual([]);
    // Private events never reach the public events table.
    expect(await t.run((ctx) => ctx.db.query("events").collect())).toEqual([]);
    expect((await me.client.query(api.myCalendars.list, {}))![0]).toMatchObject({ eventCount: 1, lastError: null });

    // Removing the calendar turns the address off.
    await me.client.mutation(api.myCalendars.remove, { id: cal._id });
    await post(forwardTo(address));
    expect(await t.run((ctx) => ctx.db.query("my_events").collect())).toEqual([]);
  });

  test("without a model key, the student is told instead of silently getting nothing", async () => {
    const { as, post } = await setup();
    const fetchMock = stubModel();
    vi.stubEnv("MODEL_API_KEY", "");
    const me = await as("ada");
    const address = await me.client.mutation(api.inbound.createForwardingAddress, {});
    await post(forwardTo(address));
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await me.client.query(api.myCalendars.list, {}))![0].lastError).toMatch(/isn't turned on/);
  });

  test("the public inbox only reads lists we've added, and drops forged ones", async () => {
    const { t, post } = await setup();
    const model = stubModel();
    await post(list);
    expect(model).not.toHaveBeenCalled(); // not an allowed list yet

    await t.mutation(internal.inbound.addList, { address: "Dance-Collective@lists.stanford.edu", name: "Stanford Dance Collective" });
    await post({ ...list, headers: { ...list.headers, "Received-SPF": "fail" } });
    expect(model).not.toHaveBeenCalled();

    await post(list);
    const events = await t.run((ctx) => ctx.db.query("events").collect());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ title: "Winter Showcase", source: "email:dance-collective@lists.stanford.edu", url: "https://example.org/dance/winter-showcase" });

    // The cron never tries to fetch a mailing list.
    const due = await t.mutation(internal.ingest.runDue, { force: true });
    expect(due).not.toContain("Stanford Dance Collective");

    const sources = await t.query(api.sources.list, {});
    expect(sources.lists).toEqual([expect.objectContaining({ name: "Stanford Dance Collective", homepage: "https://mailman.stanford.edu/mailman/listinfo/dance-collective", everyMinutes: null })]);
    expect(sources.sources.map((s) => s.name)).not.toContain("Stanford Dance Collective");
  });
});

describe("sources page", () => {
  test("lists public feeds with human homepages, and nothing personal", async () => {
    const { t, as } = await setup();
    await t.mutation(internal.ingest.runDue, {}); // creates the default feeds
    const me = await as("ada");
    await t.run((ctx) =>
      ctx.db.insert("my_calendars", { userId: me.userId, name: "Classes", url: "https://secret.example/cal.ics", host: "secret.example", kind: "other", createdAt: NOW, nextFetchAt: NOW }),
    );
    const { sources, discovered } = await t.query(api.sources.list, {});
    const byName = new Map(sources.map((s) => [s.name, s]));
    expect(byName.get("Stanford Events (events.stanford.edu)")).toMatchObject({ homepage: "https://events.stanford.edu", method: "Public events API", everyMinutes: 120 });
    expect(byName.get("StartX (Luma)")?.homepage).toBe("https://lu.ma");
    expect(byName.get("Stanford GSB events")?.method).toMatch(/AI model/);
    expect(JSON.stringify(sources)).not.toContain("secret.example");
    expect(discovered.count).toBe(0);
  });
});

describe("usage stats", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  test("one activity row per student per day, counted in the report, removed with the account", async () => {
    const { t, as } = await setup();
    const ada = await as("ada");
    const bob = await as("bob");
    await ada.client.mutation(api.stats.ping, {});
    await ada.client.mutation(api.stats.ping, {});
    await bob.client.mutation(api.stats.ping, {});
    await t.mutation(api.stats.ping, {}); // signed out: ignored
    vi.setSystemTime(NOW + 86_400_000);
    await ada.client.mutation(api.stats.ping, {});

    const report = await t.query(internal.stats.report, { days: 3 });
    expect(report.users).toMatchObject({ total: 2, onboarded: 2 });
    expect(report.active).toEqual({ today: 1, last7Days: 2, last30Days: 2 });
    expect(report.daily).toEqual([
      { day: "2026-11-19", active: 0 },
      { day: "2026-11-20", active: 2 },
      { day: "2026-11-21", active: 1 },
    ]);

    await ada.client.mutation(api.users.deleteAccount, {});
    expect(await t.run((ctx) => ctx.db.query("activity_days").collect())).toHaveLength(1);
  });
});
