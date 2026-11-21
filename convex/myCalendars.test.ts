import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import outlookIcs from "../fixtures/my-calendar/outlook-published.ics?raw";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { parseIcal } from "./adapters/ical";
import { checkSubscribeUrl } from "./lib/subscribeUrl";
import { toMyEvents } from "./myCalendars";
import schema from "./schema";

const modules = import.meta.glob(["./**/*.ts", "./**/*.js", "!./**/*.test.ts", "!./**/*.d.ts"]);
/** Saturday 2026-11-21, noon Pacific. */
const NOW = Date.parse("2026-11-21T12:00:00-08:00");
const FEED = "https://outlook.office365.com/owa/calendar/abc123@stanford.edu/s3cr3t/calendar.ics";
const codeOf = (promise: Promise<unknown>) => promise.then(() => "ok", (e: { data?: { code?: string } }) => e.data?.code ?? String(e));
const pt = (local: string) => Date.parse(`${local}-08:00`);
const pdt = (local: string) => Date.parse(`${local}-07:00`);

async function setup() {
  const t = convexTest(schema, modules);
  const as = async (sunetId: string) => {
    const userId: Id<"users"> = await t.run((ctx) => ctx.db.insert("users", { email: `${sunetId}@stanford.edu`, sunetId, interests: [], onboardedAt: NOW }));
    return { userId, client: t.withIdentity({ subject: `${userId}|session-${sunetId}` }) };
  };
  return { t, as };
}

describe("subscribe links", () => {
  test.each([
    ["webcal://outlook.office365.com/owa/calendar/x/y/calendar.ics", "https://outlook.office365.com/owa/calendar/x/y/calendar.ics", "outlook"],
    ["https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc/basic.ics", "https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc/basic.ics", "google"],
    ["  https://canvas.stanford.edu/feeds/calendars/user_abc.ics  ", "https://canvas.stanford.edu/feeds/calendars/user_abc.ics", "canvas"],
    ["webcal://p42-caldav.icloud.com/published/2/abc", "https://p42-caldav.icloud.com/published/2/abc", "apple"],
    ["https://example.org/team.ics#frag", "https://example.org/team.ics", "other"],
  ])("accepts %s", (input, url, kind) => {
    expect(checkSubscribeUrl(input)).toMatchObject({ ok: true, url, kind });
  });

  test.each([
    "",
    "not a link",
    "http://calendar.google.com/x.ics",
    "ftp://example.org/x.ics",
    "https://127.0.0.1/x.ics",
    "https://[::1]/x.ics",
    "https://localhost/x.ics",
    "https://printer.local/x.ics",
    "https://intranet/x.ics",
    "https://example.org:8443/x.ics",
    "https://user:pw@example.org/x.ics",
  ])("refuses %j", (input) => {
    expect(checkSubscribeUrl(input).ok).toBe(false);
  });
});

describe("toMyEvents (Outlook published calendar)", () => {
  const events = toMyEvents(outlookIcs, FEED, new Date(NOW));
  const titled = (title: string) => events.filter((e) => e.title === title);

  test("expands the weekly class, honoring EXDATE and the moved instance, across DST", () => {
    const lectures = titled("CS 161 Lecture");
    // Tue/Thu from Sep 29 through Dec 3 is 20 meetings; Nov 26 is excluded and Nov 24 moved.
    expect(lectures).toHaveLength(18);
    expect(lectures[0].startTime).toBe(pdt("2026-09-29T10:30:00"));
    expect(lectures.at(-1)!.startTime).toBe(pt("2026-12-03T10:30:00"));
    expect(lectures.some((e) => e.startTime === pt("2026-11-26T10:30:00"))).toBe(false);
    expect(lectures.every((e) => e.timezone === "America/Los_Angeles" && e.location === "NVIDIA Auditorium")).toBe(true);
    const moved = titled("CS 161 Lecture (moved: review session)");
    expect(moved).toMatchObject([{ startTime: pt("2026-11-24T13:00:00"), endTime: pt("2026-11-24T14:20:00"), location: "Gates B01" }]);
  });

  test("keeps the student's private events, marks all-day ones, drops cancelled and long-past ones", () => {
    expect(titled("Advising appointment")).toMatchObject([{ startTime: pt("2026-11-23T14:00:00"), url: "https://teams.microsoft.com/l/meetup-join/example" }]);
    expect(titled("Thanksgiving break")).toMatchObject([{ allDay: true, startTime: pt("2026-11-26T00:00:00"), endTime: pt("2026-11-28T00:00:00") }]);
    expect(titled("Study group (cancelled)")).toEqual([]);
    expect(titled("Orientation")).toEqual([]);
  });

  test("never stores the secret subscribe link as an event's link, and keeps only web links", () => {
    expect(events.some((e) => e.url === FEED)).toBe(false);
    expect(titled("CS 161 Lecture")[0].url).toBeUndefined();
    const sneaky = outlookIcs.replace("SUMMARY:Thanksgiving break", "SUMMARY:Thanksgiving break\r\nURL:javascript:alert(1)");
    expect(toMyEvents(sneaky, FEED, new Date(NOW)).find((e) => e.title === "Thanksgiving break")!.url).toBeUndefined();
  });

  test("public feeds still drop private events (default options unchanged)", () => {
    const pub = parseIcal(outlookIcs, { source: "ical", feedUrl: FEED, now: new Date(NOW) });
    expect(pub.some((e) => e.title === "Advising appointment")).toBe(false);
    expect(pub.every((e) => e.sourceTags === undefined)).toBe(true);
  });
});

describe("my calendars backend", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("events are private to the student; the subscribe link is never returned", async () => {
    const { t, as } = await setup();
    const jane = await as("jdoe");
    const sam = await as("sam");
    const id = await jane.client.mutation(api.myCalendars.add, { url: FEED.replace("https://", "webcal://") });
    await t.mutation(internal.myCalendars.applySync, { calendarId: id, url: FEED, events: toMyEvents(outlookIcs, FEED, new Date(NOW)) });

    const list = (await jane.client.query(api.myCalendars.list, {}))!;
    expect(list).toEqual([expect.objectContaining({ _id: id, name: "Outlook", host: "outlook.office365.com", kind: "outlook", eventCount: 21, lastError: null })]);
    expect(JSON.stringify(list)).not.toContain("s3cr3t");

    const week = { from: pt("2026-11-22T00:00:00"), to: pt("2026-11-29T00:00:00") };
    const mine = (await jane.client.query(api.myCalendars.range, week))!;
    expect(mine.map((e) => e.title)).toEqual(["Advising appointment", "CS 161 Lecture (moved: review session)", "Thanksgiving break"]);
    expect(JSON.stringify(mine)).not.toContain("s3cr3t");

    expect(await sam.client.query(api.myCalendars.list, {})).toEqual([]);
    expect(await sam.client.query(api.myCalendars.range, week)).toEqual([]);
    expect(await t.query(api.myCalendars.range, week)).toBeNull();
    expect(await codeOf(sam.client.mutation(api.myCalendars.remove, { id }))).toBe("not_found");
    expect(await codeOf(sam.client.mutation(api.myCalendars.rename, { id, name: "mine now" }))).toBe("not_found");
    expect(await codeOf(t.mutation(api.myCalendars.add, { url: FEED }))).toBe("signed_out");
  });

  test("re-sync updates, adds and removes by UID; remove and account deletion clean up", async () => {
    const { t, as } = await setup();
    const jane = await as("jdoe");
    const id = await jane.client.mutation(api.myCalendars.add, { url: FEED, name: "  Stanford   Outlook " });
    const first = toMyEvents(outlookIcs, FEED, new Date(NOW));
    await t.mutation(internal.myCalendars.applySync, { calendarId: id, url: FEED, events: first });
    const edited = first.filter((e) => e.title !== "Thanksgiving break").map((e) => (e.title === "Advising appointment" ? { ...e, location: "Sweet Hall" } : e));
    await t.mutation(internal.myCalendars.applySync, { calendarId: id, url: FEED, events: edited });
    const rows = await t.run((ctx) => ctx.db.query("my_events").collect());
    expect(rows).toHaveLength(20);
    expect(rows.find((r) => r.title === "Advising appointment")!.location).toBe("Sweet Hall");
    expect((await jane.client.query(api.myCalendars.list, {}))![0]).toMatchObject({ name: "Stanford Outlook", eventCount: 20 });

    // A failed sync keeps the last good events and shows the error.
    await t.mutation(internal.myCalendars.applySync, { calendarId: id, url: FEED, error: "The calendar wasn't found." });
    expect((await jane.client.query(api.myCalendars.list, {}))![0]).toMatchObject({ lastError: "The calendar wasn't found.", eventCount: 20 });
    expect(await t.run((ctx) => ctx.db.query("my_events").collect())).toHaveLength(20);

    await jane.client.mutation(api.myCalendars.remove, { id });
    expect(await t.run((ctx) => ctx.db.query("my_events").collect())).toEqual([]);

    const again = await jane.client.mutation(api.myCalendars.add, { url: FEED });
    await t.mutation(internal.myCalendars.applySync, { calendarId: again, url: FEED, events: first });
    await jane.client.mutation(api.users.deleteAccount, {});
    expect(await t.run((ctx) => ctx.db.query("my_calendars").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("my_events").collect())).toEqual([]);
  });

  test("refuses bad links, duplicates and too many calendars", async () => {
    const { as } = await setup();
    const { client } = await as("jdoe");
    expect(await codeOf(client.mutation(api.myCalendars.add, { url: "https://localhost/cal.ics" }))).toBe("bad_url");
    await client.mutation(api.myCalendars.add, { url: FEED });
    expect(await codeOf(client.mutation(api.myCalendars.add, { url: FEED.replace("https://", "webcal://") }))).toBe("duplicate");
    for (let i = 1; i < 12; i++) await client.mutation(api.myCalendars.add, { url: `https://example.org/cal-${i}.ics` });
    expect(await codeOf(client.mutation(api.myCalendars.add, { url: "https://example.org/one-more.ics" }))).toBe("too_many");
  });

  test("sync reads the feed, and refuses redirects to internal addresses", async () => {
    const { t, as } = await setup();
    const { client } = await as("jdoe");
    const fetchMock = vi.fn(async (url: string) =>
      url === FEED
        ? new Response(outlookIcs, { status: 200, headers: { "content-type": "text/calendar" } })
        : new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const ok = await client.mutation(api.myCalendars.add, { url: FEED });
    await t.action(internal.myCalendars.sync, { calendarId: ok });
    expect((await client.query(api.myCalendars.list, {}))![0]).toMatchObject({ eventCount: 21, lastError: null });

    const bad = await client.mutation(api.myCalendars.add, { url: "https://example.org/redirects.ics" });
    await t.action(internal.myCalendars.sync, { calendarId: bad });
    const row = (await client.query(api.myCalendars.list, {}))!.find((c) => c._id === bad)!;
    expect(row.lastError).toMatch(/redirects somewhere/);
    expect(fetchMock.mock.calls.map(([u]) => u)).not.toContain("http://169.254.169.254/latest/meta-data");
  }, 20_000);

  test("the cron picks up due calendars once", async () => {
    const { t, as } = await setup();
    const { client } = await as("jdoe");
    await client.mutation(api.myCalendars.add, { url: FEED });
    expect(await t.mutation(internal.myCalendars.syncDue, {})).toBe(0);
    vi.setSystemTime(NOW + 61 * 60_000);
    expect(await t.mutation(internal.myCalendars.syncDue, {})).toBe(1);
    expect(await t.mutation(internal.myCalendars.syncDue, {})).toBe(0);
  });
});
