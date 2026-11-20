import type { Infer } from "convex/values";
import { distanceKm } from "../lib/geo";
import { httpsUrl } from "../lib/media";
import type { RawEvent } from "../lib/rawEvent";
import { CAMPUS } from "../lib/stanford";
import { isListingWorthShowing, rulesEnricher, type Enricher, type TaggerInput } from "../lib/tagger";
import type { normalizedEvent } from "../schema";

export type NormalizedEvent = Infer<typeof normalizedEvent>;

/** In-person events farther than this from the Main Quad (e.g. a Stanford talk in DC) are dropped. */
export const MAX_DISTANCE_KM = 40;
/** Source tag an adapter adds when the listing is an all-day event (keeps rawEvent.ts unchanged). */
export const ALL_DAY_TAG = "all-day";

const stripHtml = (text: string) =>
  text
    .replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

type Prepared = { base: Omit<NormalizedEvent, "category" | "tags" | "freeFood" | "forStudents">; input: TaggerInput };

function prepare(raw: RawEvent): Prepared | null {
  const startTime = Date.parse(raw.startsAt);
  if (Number.isNaN(startTime)) return null;
  const parsedEnd = raw.endsAt ? Date.parse(raw.endsAt) : NaN;
  const endTime = Number.isNaN(parsedEnd) || parsedEnd < startTime ? undefined : parsedEnd;
  const loc = raw.location;
  if (!loc.online && loc.lat !== undefined && loc.lng !== undefined && distanceKm(CAMPUS, { lat: loc.lat, lng: loc.lng }) > MAX_DISTANCE_KM) return null;

  const description = stripHtml(raw.description);
  const sourceTags = (raw.sourceTags ?? []).filter((t) => t !== ALL_DAY_TAG);
  const input: TaggerInput = { title: raw.title.trim(), description, organizer: raw.organizer, sourceTags, sourceEventType: raw.sourceEventType };
  if (!input.title || !isListingWorthShowing(input)) return null;

  return {
    input,
    base: {
      title: input.title,
      description,
      startTime,
      endTime,
      ...((raw.sourceTags ?? []).includes(ALL_DAY_TAG) ? { allDay: true } : {}),
      timezone: raw.timezone,
      venue: loc.online ? undefined : loc.name,
      address: loc.online ? undefined : loc.address,
      lat: loc.lat,
      lng: loc.lng,
      isOnline: loc.online,
      url: raw.url,
      imageUrl: httpsUrl(raw.imageUrl),
      source: raw.source,
      sourceId: raw.sourceId,
      organizer: raw.organizer,
    },
  };
}

/** RawEvent[] -> events rows, index-aligned with the input (null = dropped). */
export async function normalizeAll(raws: RawEvent[], enricher: Enricher = rulesEnricher): Promise<(NormalizedEvent | null)[]> {
  const prepared = raws.map(prepare);
  const kept = prepared.filter((p): p is Prepared => p !== null);
  const enrichments = await enricher.enrich(kept.map((p) => p.input));
  const byPrepared = new Map(kept.map((p, i) => [p, enrichments[i]]));
  return prepared.map((p) => {
    if (!p) return null;
    const e = byPrepared.get(p)!;
    return dropUndefined({ ...p.base, category: e.category, tags: e.tags, freeFood: e.freeFood, forStudents: e.forStudents });
  });
}

export async function normalize(raw: RawEvent, enricher?: Enricher): Promise<NormalizedEvent | null> {
  return (await normalizeAll([raw], enricher))[0];
}

function dropUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export const searchTextOf = (e: Pick<NormalizedEvent, "title" | "organizer" | "venue" | "description">) =>
  [e.title, e.organizer, e.venue, e.description.slice(0, 400)].filter(Boolean).join(" \n");
