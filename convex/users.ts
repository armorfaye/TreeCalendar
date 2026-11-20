import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { INTEREST_IDS, isInterest } from "./lib/categories";
import { friendshipsOf } from "./lib/friends";
import { currentUser, requireUser } from "./lib/me";

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name ?? null,
      email: user.email,
      sunetId: user.sunetId,
      image: user.image ?? null,
      interests: user.interests,
      onboarded: user.onboardedAt !== undefined,
    };
  },
});

export const setInterests = mutation({
  args: { interests: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { interests }) => {
    const user = await requireUser(ctx);
    const clean = [...new Set(interests.filter(isInterest))].slice(0, INTEREST_IDS.length);
    await ctx.db.patch(user._id, { interests: clean, onboardedAt: user.onboardedAt ?? Date.now() });
    return null;
  },
});

/** Removes the student and everything tied to them: saves, going, friendships, sign-in sessions. */
export const deleteAccount = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const owned = await Promise.all([
      ctx.db.query("saves").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
      ctx.db.query("going").withIndex("by_user_event", (q) => q.eq("userId", user._id)).collect(),
      ctx.db.query("rate_limits").withIndex("by_user_kind", (q) => q.eq("userId", user._id)).collect(),
      friendshipsOf(ctx, user._id),
      ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", user._id)).collect(),
    ]);
    for (const rows of owned) for (const row of rows) await ctx.db.delete(row._id);
    const sessions = await ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", user._id)).collect();
    for (const session of sessions) {
      const tokens = await ctx.db.query("authRefreshTokens").withIndex("sessionId", (q) => q.eq("sessionId", session._id)).collect();
      for (const token of tokens) await ctx.db.delete(token._id);
      await ctx.db.delete(session._id);
    }
    await ctx.db.delete(user._id);
    return null;
  },
});
