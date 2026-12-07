import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export const UPLOAD_NOT_FOUND = "Upload not found. Try again.";

type UploadCtx = Pick<MutationCtx, "db" | "storage">;

function claimOf(ctx: Pick<QueryCtx, "db">, storageId: Id<"_storage">) {
  return ctx.db
    .query("uploads")
    .withIndex("by_storage", (q) => q.eq("storageId", storageId))
    .unique();
}

export async function claimUpload(
  ctx: Pick<MutationCtx, "db">,
  userId: Id<"users">,
  storageId: Id<"_storage">,
): Promise<number | null> {
  const meta = await ctx.db.system.get("_storage", storageId);
  if (!meta) return null;
  const claim = await claimOf(ctx, storageId);
  if (claim && claim.userId !== userId) return null;
  if (!claim) await ctx.db.insert("uploads", { userId, storageId });
  return meta.size;
}

export async function dropUpload(
  ctx: UploadCtx,
  userId: Id<"users">,
  storageId: Id<"_storage">,
): Promise<void> {
  const claim = await claimOf(ctx, storageId);
  if (!claim || claim.userId !== userId) return;
  if (await ctx.db.system.get("_storage", storageId)) {
    await ctx.storage.delete(storageId);
  }
  await ctx.db.delete("uploads", claim._id);
}
