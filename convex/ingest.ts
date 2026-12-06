import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { resolveAdapter } from "./adapters";
import { modelConfigured, modelFromEnv } from "./adapters/llm/adapter";
import { SOURCE as EXTRACT_SOURCE } from "./adapters/llm/extract";
import { stripPage } from "./adapters/llm/strip";
import type { Http } from "./lib/adapter";
import { discoverFeeds, shouldRetire } from "./lib/discover";
import { fingerprint, hash53 } from "./lib/fingerprint";
import { RobotsDisallowedError, makeHttp } from "./lib/http";
import { TAG_JSON_SCHEMA, modelEnricher } from "./lib/modelTagger";
import { rawEvent } from "./lib/rawEvent";
import { ensureDefaults, markListingsGone, upsertEvent, upsertRawListing } from "./lib/store";
import { TIMEZONE } from "./lib/stanford";
import { rulesEnricher } from "./lib/tagger";
import { normalizeAll } from "./normalize";
import { normalizedEvent } from "./schema";

const BATCH = 50;
const CHECK_BATCH = 200;
const SWEEP_BATCH = 50;
const MINUTE = 60_000;
const fetchStatus = v.union(v.literal("ok"), v.literal("error"), v.literal("skipped_robots"));

/** Rules always run; with MODEL_API_KEY set, gpt-oss refines category / topics / free food in batches. */
export const enricherFromEnv = () =>
  modelConfigured() ? modelEnricher(modelFromEnv({ jsonSchema: TAG_JSON_SCHEMA, schemaName: "event_labels", maxCompletionTokens: 3000 })) : rulesEnricher;

/** Reuses a response within one run, so the page-hash check and the extractor share a single fetch. */
function memoHttp(http: Http): Http {
  const seen = new Map<string, Promise<string>>();
  return {
    text(url, accept, headers) {
      const key = `${url}|${accept ?? ""}`;
      if (!seen.has(key)) seen.set(key, http.text(url, accept, headers));
      return seen.get(key)!;
    },
  };
}

export function selectDueFeeds(ctx: QueryCtx, now: number, limit = 25) {
  return ctx.db
    .query("feeds")
    .withIndex("by_enabled_nextFetchAt", (q) => q.eq("enabled", true).lte("nextFetchAt", now))
    .take(limit);
}

export const getFeed = internalQuery({
  args: { feedId: v.id("feeds") },
  handler: (ctx, { feedId }) => ctx.db.get(feedId),
});

export const store = internalMutation({
  args: {
    feedId: v.id("feeds"),
    items: v.array(v.object({ raw: rawEvent, event: v.union(normalizedEvent, v.null()), hash: v.string() })),
  },
  returns: v.null(),
  handler: async (ctx, { feedId, items }) => {
    const dropped: Id<"raw_listings">[] = [];
    for (const { raw, event, hash } of items) {
      const rawListingId = await upsertRawListing(ctx, raw, feedId, hash);
      if (event) await upsertEvent(ctx, event, rawListingId);
      else dropped.push(rawListingId);
    }
    await markListingsGone(ctx, dropped);
    return null;
  },
});

/**
 * Which listings are byte-for-byte what we already stored (same fingerprint, still live).
 * Those skip normalizing and model tagging entirely; we only bump fetchedAt so sweep keeps them.
 */
export const unchangedListings = internalQuery({
  args: { items: v.array(v.object({ source: v.string(), sourceId: v.string(), hash: v.string() })) },
  /** Aligned with `items`: the stored listing's id when unchanged, else null. */
  returns: v.array(v.union(v.id("raw_listings"), v.null())),
  handler: async (ctx, { items }) => {
    const out: (Id<"raw_listings"> | null)[] = [];
    for (const { source, sourceId, hash } of items) {
      const listing = await ctx.db
        .query("raw_listings")
        .withIndex("by_source_sourceId", (q) => q.eq("source", source).eq("sourceId", sourceId))
        .unique();
      out.push(listing && listing.contentHash === hash && listing.missingSince === undefined ? listing._id : null);
    }
    return out;
  },
});

export const touchListings = internalMutation({
  args: { feedId: v.id("feeds"), ids: v.array(v.id("raw_listings")) },
  returns: v.null(),
  handler: async (ctx, { feedId, ids }) => {
    const now = Date.now();
    for (const id of ids) await ctx.db.patch(id, { fetchedAt: now, feedId });
    return null;
  },
});

/** Feeds found by following links. Known URLs are left alone, so a retired feed stays retired. */
export const addDiscoveredFeeds = internalMutation({
  args: {
    from: v.string(),
    feeds: v.array(v.object({ source: v.string(), name: v.string(), url: v.string(), tier: v.string(), intervalMinutes: v.number() })),
  },
  returns: v.number(),
  handler: async (ctx, { from, feeds }) => {
    let added = 0;
    for (const feed of feeds) {
      const known = await ctx.db
        .query("feeds")
        .withIndex("by_url", (q) => q.eq("url", feed.url))
        .first();
      if (known) continue;
      await ctx.db.insert("feeds", { ...feed, enabled: true, discoveredFrom: from, nextFetchAt: Date.now() });
      added++;
    }
    return added;
  },
});

/** Listings a feed stopped returning are marked missing, and their events hidden. */
export const sweep = internalMutation({
  args: { feedId: v.id("feeds"), startedAt: v.number() },
  returns: v.object({ swept: v.number(), hidden: v.number() }),
  handler: async (ctx, { feedId, startedAt }) => {
    const stale = await ctx.db
      .query("raw_listings")
      .withIndex("by_feed_missing_fetchedAt", (q) => q.eq("feedId", feedId).eq("missingSince", undefined).lt("fetchedAt", startedAt))
      .take(SWEEP_BATCH);
    const hidden = await markListingsGone(ctx, stale.map((l) => l._id));
    return { swept: stale.length, hidden };
  },
});

export const logFetch = internalMutation({
  args: {
    feedId: v.id("feeds"),
    startedAt: v.number(),
    status: fetchStatus,
    rawCount: v.number(),
    insertedCount: v.number(),
    error: v.optional(v.string()),
    contentHash: v.optional(v.string()),
    retire: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, { contentHash, retire, ...args }) => {
    const finishedAt = Date.now();
    await ctx.db.insert("fetch_log", { ...args, finishedAt, durationMs: finishedAt - args.startedAt });
    const feed = await ctx.db.get(args.feedId);
    if (!feed) return null;
    await ctx.db.patch(args.feedId, {
      lastFetchedAt: finishedAt,
      nextFetchAt: finishedAt + feed.intervalMinutes * MINUTE,
      lastStatus: args.status === "ok" ? "ok" : "error",
      ...(contentHash ? { contentHash } : {}),
      ...(retire ? { enabled: false } : {}),
    });
    return null;
  },
});

export const runFeed = internalAction({
  args: { feedId: v.id("feeds") },
  returns: v.object({ fetched: v.number(), kept: v.number(), skipped: v.optional(v.number()) }),
  handler: async (ctx, { feedId }): Promise<{ fetched: number; kept: number; skipped?: number }> => {
    if (process.env.SCRAPING_PAUSED) return { fetched: 0, kept: 0 };
    const feed: Doc<"feeds"> | null = await ctx.runQuery(internal.ingest.getFeed, { feedId });
    if (!feed) throw new Error(`Unknown feed ${feedId}`);
    const startedAt = Date.now();
    const adapter = resolveAdapter(feed);
    if (!adapter) {
      const error = `No adapter for source ${feed.source}${feed.tier ? ` or tier ${feed.tier}` : ""}`;
      await ctx.runMutation(internal.ingest.logFetch, { feedId, startedAt, status: "error", rawCount: 0, insertedCount: 0, error });
      return { fetched: 0, kept: 0 };
    }
    try {
      const http = memoHttp(makeHttp(ctx));
      const log = (extra: { rawCount: number; insertedCount: number; error?: string; contentHash?: string; retire?: boolean }) =>
        ctx.runMutation(internal.ingest.logFetch, { feedId, startedAt, status: "ok", ...extra });

      // Model extraction reads a whole page: if the page text is unchanged, so are its events.
      let contentHash: string | undefined;
      if (adapter.source === EXTRACT_SOURCE) {
        if (!modelConfigured()) {
          await log({ rawCount: 0, insertedCount: 0, error: "Skipped: set MODEL_API_KEY to read this page" });
          return { fetched: 0, kept: 0 };
        }
        contentHash = hash53(stripPage(await http.text(feed.url, "text/html"), feed.url, TIMEZONE));
        if (contentHash === feed.contentHash) {
          await log({ rawCount: 0, insertedCount: 0, error: "Unchanged page; model call skipped" });
          return { fetched: 0, kept: 0 };
        }
      }

      const raws = await adapter.fetch(feed, http);
      const tagger = modelConfigured() ? "model" : "rules";
      const hashes = raws.map((raw) => fingerprint(raw, tagger));

      // Only new or edited listings are normalized and sent to the model.
      const unchanged = new Set<number>();
      for (let i = 0; i < raws.length; i += CHECK_BATCH) {
        const chunk = raws.slice(i, i + CHECK_BATCH).map((r, j) => ({ source: r.source, sourceId: r.sourceId, hash: hashes[i + j] }));
        const matches = await ctx.runQuery(internal.ingest.unchangedListings, { items: chunk });
        const ids = matches.filter((id): id is Id<"raw_listings"> => id !== null);
        if (ids.length) await ctx.runMutation(internal.ingest.touchListings, { feedId, ids });
        matches.forEach((id, j) => id && unchanged.add(i + j));
      }
      const changed = raws.flatMap((raw, i) => (unchanged.has(i) ? [] : [{ raw, hash: hashes[i] }]));
      const events = await normalizeAll(
        changed.map((c) => c.raw),
        enricherFromEnv(),
      );
      const items = changed.map((c, i) => ({ ...c, event: events[i] }));
      for (let i = 0; i < items.length; i += BATCH) {
        await ctx.runMutation(internal.ingest.store, { feedId, items: items.slice(i, i + BATCH) });
      }
      let swept: number;
      do swept = (await ctx.runMutation(internal.ingest.sweep, { feedId, startedAt })).swept;
      while (swept === SWEEP_BATCH);

      const discovered = discoverFeeds(changed.map((c) => c.raw));
      if (discovered.length) await ctx.runMutation(internal.ingest.addDiscoveredFeeds, { from: feed.name, feeds: discovered });

      const kept = events.filter(Boolean).length;
      const retire = !!feed.discoveredFrom && feed.tier === "JSON-LD" && shouldRetire(raws, Date.now());
      await log({ rawCount: raws.length, insertedCount: kept, contentHash, retire });
      return { fetched: raws.length, kept, skipped: unchanged.size };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      const status = err instanceof RobotsDisallowedError ? "skipped_robots" : "error";
      await ctx.runMutation(internal.ingest.logFetch, { feedId, startedAt, status, rawCount: 0, insertedCount: 0, error });
      if (status === "skipped_robots") return { fetched: 0, kept: 0 };
      throw err;
    }
  },
});

export const runDue = internalMutation({
  args: { force: v.optional(v.boolean()), limit: v.optional(v.number()) },
  returns: v.array(v.string()),
  handler: async (ctx, { force, limit }) => {
    // Kill switch: `npx convex env set SCRAPING_PAUSED 1` stops all scheduled fetching (and model calls).
    if (process.env.SCRAPING_PAUSED) return [];
    await ensureDefaults(ctx);
    const now = Date.now();
    // Mailing-list feeds (tier "email") are filled by inbound.ts when mail arrives, never fetched.
    const due = (force ? (await ctx.db.query("feeds").collect()).filter((f) => f.enabled) : await selectDueFeeds(ctx, now, limit)).filter((f) => f.tier !== "email");
    for (const feed of due) {
      await ctx.db.patch(feed._id, { nextFetchAt: now + feed.intervalMinutes * MINUTE });
      await ctx.scheduler.runAfter(0, internal.ingest.runFeed, { feedId: feed._id });
    }
    return due.map((f) => f.name);
  },
});
