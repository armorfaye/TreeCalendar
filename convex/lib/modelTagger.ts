import type { CompleteFn } from "../adapters/llm/client";
import { CATEGORIES, CATEGORY_IDS, INTEREST_IDS, INTERESTS } from "./categories";
import { rulesEnrich, sanitizeEnrichment, type Enricher, type Enrichment, type TaggerInput } from "./tagger";

export const TAG_BATCH = 15;

export const TAG_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["i", "category", "tags", "freeFood", "forStudents"],
        properties: {
          i: { type: "integer" },
          category: { type: "string", enum: CATEGORY_IDS },
          tags: { type: "array", items: { type: "string", enum: INTEREST_IDS } },
          freeFood: { type: "boolean" },
          forStudents: { type: "boolean" },
        },
      },
    },
  },
} as const;

export const TAG_SYSTEM_PROMPT = `You label Stanford campus events for a student event app. For each numbered event return {"i", "category", "tags", "freeFood", "forStudents"}.
- category: exactly one of ${CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ")}.
- tags: zero to three topics from ${INTERESTS.map((i) => `${i.id} (${i.label})`).join(", ")}. Only topics the event is clearly about.
- freeFood: true only if the text says food, snacks, refreshments, or a meal is provided to attendees at no cost. Ticketed dinners and "bring your own" are false.
- forStudents: true if students can attend and would plausibly want to (open to everyone counts). False for staff-only, faculty-only, patient recruitment, or alumni-only listings.
Return {"results": [...]} with one entry per event, in order.`;

const describe = (input: TaggerInput, i: number) =>
  [
    `#${i} ${input.title}`,
    input.organizer ? `Host: ${input.organizer}` : "",
    input.sourceTags.length ? `Labels: ${input.sourceTags.join(", ")}` : "",
    input.description.replace(/\s+/g, " ").slice(0, 600),
  ]
    .filter(Boolean)
    .join("\n");

/**
 * Labels events with the open model in batches of TAG_BATCH, falling back to the rules
 * per event when the model errors, skips an index, or returns an unknown id.
 */
export function modelEnricher(complete: CompleteFn): Enricher {
  return {
    async enrich(inputs) {
      const out: Enrichment[] = inputs.map(rulesEnrich);
      for (let start = 0; start < inputs.length; start += TAG_BATCH) {
        const batch = inputs.slice(start, start + TAG_BATCH);
        try {
          const content = await complete([
            { role: "system", content: TAG_SYSTEM_PROMPT },
            { role: "user", content: batch.map(describe).join("\n\n") },
          ]);
          const results = (JSON.parse(content) as { results?: unknown }).results;
          if (!Array.isArray(results)) continue;
          for (const r of results) {
            const i = (r as { i?: unknown })?.i;
            if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= batch.length) continue;
            out[start + i] = sanitizeEnrichment(r, out[start + i]);
          }
        } catch (err) {
          console.warn(`model tagging failed, using rules for ${batch.length} events: ${err instanceof Error ? err.message : err}`);
        }
      }
      return out;
    },
  };
}
