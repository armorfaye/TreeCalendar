import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { MAX_REQUESTS_PER_DAY, displayName, friendshipBetween, friendshipsOf, otherUserId } from "./lib/friends";
import { currentUser, hitRateLimit, requireUser } from "./lib/me";
import { normalizeSunetId } from "./lib/stanford";

const fail = (code: string, message: string): never => {
  throw new ConvexError({ code, message });
};

const person = (u: Doc<"users">) => ({ userId: u._id, name: displayName(u), sunetId: u.sunetId, image: u.image ?? null });

/** Friend someone by SUNet ID. If they already asked you, this accepts instead. */
export const request = mutation({
  args: { sunetId: v.string() },
  returns: v.union(v.literal("pending"), v.literal("accepted")),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const sunetId = normalizeSunetId(args.sunetId);
    if (!sunetId) return fail("invalid", "Enter a SUNet ID, like jdoe");
    if (sunetId === user.sunetId) return fail("self", "That's you");
    const target = await ctx.db
      .query("users")
      .withIndex("by_sunet", (q) => q.eq("sunetId", sunetId))
      .unique();
    if (!target) return fail("not_found", `${sunetId} isn't on TreeCalendar yet. Send them the app!`);
    const existing = await friendshipBetween(ctx, user._id, target._id);
    if (existing?.status === "accepted") return fail("already_friends", "You're already friends");
    if (existing?.requesterId === user._id) return fail("already_requested", "Request already sent");
    await hitRateLimit(ctx, user._id, "friend_request", MAX_REQUESTS_PER_DAY, undefined, "That's a lot of friend requests for one day. Try again tomorrow.");
    if (existing) {
      await ctx.db.patch(existing._id, { status: "accepted", respondedAt: Date.now() });
      return "accepted";
    }
    await ctx.db.insert("friendships", { requesterId: user._id, addresseeId: target._id, status: "pending", createdAt: Date.now() });
    return "pending";
  },
});

export const respond = mutation({
  args: { requestId: v.id("friendships"), accept: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { requestId, accept }) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get(requestId);
    if (!row || row.addresseeId !== user._id || row.status !== "pending") return fail("not_found", "Request not found");
    if (accept) await ctx.db.patch(requestId, { status: "accepted", respondedAt: Date.now() });
    else await ctx.db.delete(requestId);
    return null;
  },
});

/** Unfriend, or cancel a request you sent. */
export const remove = mutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const user = await requireUser(ctx);
    const row = await friendshipBetween(ctx, user._id, userId);
    if (row && (row.status === "accepted" || row.requesterId === user._id)) await ctx.db.delete(row._id);
    return null;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const rows = await friendshipsOf(ctx, user._id);
    const friends = [];
    const incoming = [];
    const outgoing = [];
    for (const row of rows) {
      const other = await ctx.db.get(otherUserId(row, user._id));
      if (!other) continue;
      if (row.status === "accepted") friends.push(person(other));
      else if (row.addresseeId === user._id) incoming.push({ requestId: row._id, ...person(other) });
      else outgoing.push(person(other));
    }
    friends.sort((a, b) => a.name.localeCompare(b.name));
    return { friends, incoming, outgoing };
  },
});
