import { describe, expect, test, vi } from "vitest";
import { closeObjects, createClient } from "./client";

const SCHEMA = { type: "object", properties: { events: { type: "array", items: { type: "object", properties: { title: { type: "string" } } } } } };

function capture() {
  const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ choices: [{ message: { content: "{}" } }] }));
  return { fetchImpl: fetchImpl as unknown as typeof fetch, body: () => JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)) };
}

describe("model client", () => {
  test("OpenAI-style providers get a loose schema and temperature 0", async () => {
    const { fetchImpl, body } = capture();
    await createClient({ baseUrl: "https://api.groq.com/openai/v1", apiKey: "k", jsonSchema: SCHEMA, fetchImpl })([{ role: "user", content: "hi" }]);
    expect(body()).toMatchObject({ temperature: 0, response_format: { json_schema: { strict: false, schema: SCHEMA } } });
  });

  test("Anthropic gets a strict, closed schema and no temperature", async () => {
    const { fetchImpl, body } = capture();
    await createClient({ baseUrl: "https://api.anthropic.com/v1/", apiKey: "k", model: "claude-haiku-5-5", jsonSchema: SCHEMA, fetchImpl })([{ role: "user", content: "hi" }]);
    const sent = body();
    expect(sent.temperature).toBeUndefined();
    expect(sent.response_format.json_schema.strict).toBe(true);
    expect(sent.response_format.json_schema.schema.additionalProperties).toBe(false);
    expect(sent.response_format.json_schema.schema.properties.events.items.additionalProperties).toBe(false);
  });

  test("closeObjects leaves explicit settings and property names alone", () => {
    const out = closeObjects({ type: "object", additionalProperties: true, properties: { type: { type: "string" } } });
    expect(out.additionalProperties).toBe(true);
    expect(out.properties).toEqual({ type: { type: "string" } });
  });

  test("closeObjects turns a nullable enum into anyOf", () => {
    expect(closeObjects({ type: ["string", "null"], enum: ["talk", null] })).toEqual({ anyOf: [{ type: "string", enum: ["talk"] }, { type: "null" }] });
  });
});
