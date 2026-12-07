import { ConvexError } from "convex/values";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export type OwnedTable = {
  [T in TableNames]: Doc<T> extends { userId: Id<"users"> } ? T : never;
}[TableNames];

export async function getOwned<T extends OwnedTable>(
  ctx: QueryCtx,
  id: Id<T>,
  userId: Id<"users">,
): Promise<Doc<T> | null> {
  const doc = (await ctx.db.get(id)) as
    (Doc<T> & { userId: Id<"users"> }) | null;
  return doc && doc.userId === userId ? doc : null;
}

export async function requireOwned<T extends OwnedTable>(
  ctx: QueryCtx,
  id: Id<T>,
  userId: Id<"users">,
): Promise<Doc<T>> {
  const doc = await getOwned(ctx, id, userId);
  if (!doc) throw new ConvexError("Not found");
  return doc;
}

export async function getLiveOwned<T extends OwnedTable>(
  ctx: QueryCtx,
  id: Id<T>,
  userId: Id<"users">,
): Promise<Doc<T> | null> {
  const doc = await getOwned(ctx, id, userId);
  if (!doc || (doc as { deletedAt?: number }).deletedAt !== undefined) {
    return null;
  }
  return doc;
}

export async function requireLiveOwned<T extends OwnedTable>(
  ctx: QueryCtx,
  id: Id<T>,
  userId: Id<"users">,
): Promise<Doc<T>> {
  const doc = await getLiveOwned(ctx, id, userId);
  if (!doc) throw new ConvexError("Not found");
  return doc;
}
