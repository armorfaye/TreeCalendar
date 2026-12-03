import type { Adapter } from "../../lib/adapter";
import { createClient, DEFAULT_MODEL, withFallback, type CompleteFn } from "./client";
import { EVENTS_JSON_SCHEMA } from "./prompt";
import { extractEvents, SOURCE } from "./extract";

declare const process: { env: Record<string, string | undefined> };

/** Groq's OpenAI-compatible endpoint. gpt-oss-20b runs there at ~1,000 tokens/s. */
export const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";

export class NeedsReviewError extends Error {
  readonly status = "needs_review";
  constructor(
    readonly url: string,
    readonly reason: string,
  ) {
    super(`llmExtract needs review for ${url}: ${reason}`);
  }
}

export type ModelOptions = {
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  maxCompletionTokens?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
};

export const modelConfigured = (env: Record<string, string | undefined> = process.env) => !!env.MODEL_API_KEY;

/**
 * One open-weight model client for every job (page extraction, tagging, "ask").
 * MODEL_API_KEY is required; MODEL_BASE_URL / MODEL_NAME default to Groq + openai/gpt-oss-20b.
 * An optional MODEL_FALLBACK_* set (e.g. Cerebras) takes over on rate limits.
 */
export function modelFromEnv({ env = process.env, ...options }: ModelOptions): CompleteFn {
  if (!env.MODEL_API_KEY) throw new Error("MODEL_API_KEY must be set");
  const primary = createClient({
    ...options,
    baseUrl: env.MODEL_BASE_URL || DEFAULT_BASE_URL,
    apiKey: env.MODEL_API_KEY,
    model: env.MODEL_NAME || DEFAULT_MODEL,
  });
  if (!env.MODEL_FALLBACK_BASE_URL || !env.MODEL_FALLBACK_API_KEY) return primary;
  const fallback = createClient({
    ...options,
    baseUrl: env.MODEL_FALLBACK_BASE_URL,
    apiKey: env.MODEL_FALLBACK_API_KEY,
    model: env.MODEL_FALLBACK_NAME || DEFAULT_MODEL,
  });
  return withFallback(primary, fallback);
}

/** Listing pages like GSB's run to dozens of events; 4,000 output tokens cut the JSON off mid-string. */
export const EXTRACT_MAX_COMPLETION_TOKENS = 16_000;

export function modelClientFromEnv(fetchImpl?: typeof fetch): CompleteFn {
  return modelFromEnv({ jsonSchema: EVENTS_JSON_SCHEMA, schemaName: "events", maxCompletionTokens: EXTRACT_MAX_COMPLETION_TOKENS, fetchImpl });
}

export function createLlmExtractAdapter(options: { complete?: CompleteFn; now?: () => Date } = {}): Adapter {
  return {
    source: SOURCE,
    async fetch(feed, http) {
      const html = await http.text(feed.url, "text/html");
      const result = await extractEvents({
        html,
        pageUrl: feed.url,
        now: options.now?.() ?? new Date(),
        complete: options.complete ?? modelClientFromEnv(),
      });
      if (result.status === "needs_review") throw new NeedsReviewError(feed.url, result.reason);
      return result.events;
    },
  };
}

export const llmExtractAdapter = createLlmExtractAdapter();
