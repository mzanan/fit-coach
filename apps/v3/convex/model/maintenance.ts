import { WRITE_HISTORY_DAYS } from "@/lib/constants";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HISTORY_PRUNE_BATCH = 500;
export const MAINTENANCE_USER_PAGE = 100;

export async function pruneWriteHistory(
  ctx: MutationCtx,
  userId: Id<"users">,
  now = Date.now(),
): Promise<{ deleted: number; more: boolean }> {
  const stale = await ctx.db
    .query("writeChanges")
    .withIndex("by_user_created", (q) =>
      q.eq("userId", userId).lt("createdAt", now - WRITE_HISTORY_DAYS * DAY_MS),
    )
    .take(HISTORY_PRUNE_BATCH + 1);
  const batch = stale.slice(0, HISTORY_PRUNE_BATCH);
  for (const change of batch) {
    await ctx.db.delete("writeChanges", change._id);
  }
  return { deleted: batch.length, more: stale.length > batch.length };
}
