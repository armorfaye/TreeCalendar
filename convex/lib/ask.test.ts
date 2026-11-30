import { describe, expect, test } from "vitest";
import { ASK_JSON_SCHEMA, askSystemPrompt, parseAskOutput, rulesAsk } from "./ask";

describe("rulesAsk (no-model fallback)", () => {
  test.each([
    ["free food tonight", { when: "tonight", freeFood: true }],
    ["anything happening right now", { when: "now" }],
    ["free food rn", { when: "now", freeFood: true }],
    ["talks soon", { when: "now", category: "talk" }],
    ["what's on today", { when: "today" }],
    ["any concerts this weekend?", { when: "weekend", category: "arts", tags: ["music"] }],
    ["AI talks tomorrow", { when: "tomorrow", category: "talk", tags: ["ai"] }],
    ["career stuff this week", { when: "week", category: "career" }],
    ["what's happening at Bing", { when: "upcoming", search: "bing" }],
    ["", { when: "upcoming" }],
  ])("%s", (text, expected) => {
    expect(rulesAsk(text)).toEqual(expected);
  });
});

describe("parseAskOutput", () => {
  const fallback = rulesAsk("free food tonight");

  test("accepts a valid model answer and drops empty fields", () => {
    const content = JSON.stringify({ when: "today", category: null, freeFood: true, tags: [], search: "Gates" });
    expect(parseAskOutput(content, fallback)).toEqual({ when: "today", freeFood: true, search: "Gates" });
  });

  test("replaces unknown values with the rules answer and filters bad tags", () => {
    const content = JSON.stringify({ when: "someday", category: "raves", freeFood: "yes", tags: ["ai", "nope"], search: null });
    expect(parseAskOutput(content, fallback)).toEqual({ when: "tonight", freeFood: true, tags: ["ai"] });
  });

  test("falls back entirely on non-JSON", () => {
    expect(parseAskOutput("sure! here you go", fallback)).toBe(fallback);
  });

  test("prompt names the date in Pacific time and the schema lists every window", () => {
    expect(askSystemPrompt(new Date("2026-11-20T20:00:00Z"))).toContain("Friday, November 20");
    expect(ASK_JSON_SCHEMA.properties.when.enum).toContain("weekend");
  });
});
