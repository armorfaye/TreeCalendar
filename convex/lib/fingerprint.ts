import type { RawEvent } from "./rawEvent";

/**
 * Bump when normalizing or tagging changes in a way that should reprocess every stored listing.
 * Otherwise a listing whose content hasn't changed is never re-tagged, so the model is only
 * paid for new or edited events.
 */
export const PIPELINE_VERSION = 1;

/** 53-bit FNV-style string hash (cyrb53). Not cryptographic; only detects changes. */
export function hash53(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Stable JSON: object keys sorted, so field order from a source never changes the hash. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Changes when the listing, the pipeline version, or the tagger (rules vs model) changes. */
export const fingerprint = (raw: RawEvent, tagger: "rules" | "model") => hash53(`${PIPELINE_VERSION}|${tagger}|${stable(raw)}`);
