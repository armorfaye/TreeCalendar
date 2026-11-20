import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const MAX_FRIENDSHIPS = 500;
export const MAX_REQUESTS_PER_DAY = 30;

export async function friendshipBetween(ctx: QueryCtx, a: Id<"users">, b: Id<"users">) {
  return (
    (await ctx.db.query("friendships").withIndex("by_pair", (q) => q.eq("requesterId", a).eq("addresseeId", b)).unique()) ??
    (await ctx.db.query("friendships").withIndex("by_pair", (q) => q.eq("requesterId", b).eq("addresseeId", a)).unique())
  );
}

export async function friendshipsOf(ctx: QueryCtx, userId: Id<"users">) {
  const [outgoing, incoming] = await Promise.all([
    ctx.db.query("friendships").withIndex("by_pair", (q) => q.eq("requesterId", userId)).take(MAX_FRIENDSHIPS),
    ctx.db.query("friendships").withIndex("by_addressee", (q) => q.eq("addresseeId", userId)).take(MAX_FRIENDSHIPS),
  ]);
  return [...outgoing, ...incoming];
}

export const otherUserId = (row: Doc<"friendships">, userId: Id<"users">) => (row.requesterId === userId ? row.addresseeId : row.requesterId);

export async function friendIdsOf(ctx: QueryCtx, userId: Id<"users">): Promise<Id<"users">[]> {
  return (await friendshipsOf(ctx, userId)).filter((f) => f.status === "accepted").map((f) => otherUserId(f, userId));
}

export const displayName = (user: Pick<Doc<"users">, "name" | "sunetId">) => user.name ?? user.sunetId;
export const firstName = (user: Pick<Doc<"users">, "name" | "sunetId">) => user.name?.split(/\s+/)[0] ?? user.sunetId;

/** eventId -> first names of friends marked going. */
export async function friendsGoingMap(ctx: QueryCtx, userId: Id<"users">) {
  const map = new Map<Id<"events">, string[]>();
  for (const friendId of await friendIdsOf(ctx, userId)) {
    const friend = await ctx.db.get(friendId);
    if (!friend) continue;
    const rows = await ctx.db
      .query("going")
      .withIndex("by_user_event", (q) => q.eq("userId", friendId))
      .order("desc")
      .take(200);
    for (const row of rows) map.set(row.eventId, [...(map.get(row.eventId) ?? []), firstName(friend)]);
  }
  return map;
}
