import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export const AI_EVENT_KINDS = [
  "write_requested_unresolved",
  "tool_repair",
  "turn_limit_hit",
  "rate_limited",
  "cron_maintenance",
  "exchange",
  "fact_extraction_failed",
  "write_claimed_not_run",
  "tools_unavailable",
  "tool_gate",
  "provider_error",
] as const;

export const aiEventKind = v.union(
  ...AI_EVENT_KINDS.map((kind) => v.literal(kind)),
);

export type AiEventKind = Infer<typeof aiEventKind>;

export const AI_EVENT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export const RECENT_AI_EVENTS_LIMIT = 50;

export async function pruneAiEvents(
  ctx: MutationCtx,
  userId: Id<"users">,
  now = Date.now(),
): Promise<{ deleted: number }> {
  const stale = await ctx.db
    .query("aiEvents")
    .withIndex("by_user_created", (q) =>
      q.eq("userId", userId).lt("createdAt", now - AI_EVENT_RETENTION_MS),
    )
    .collect();
  for (const event of stale) {
    await ctx.db.delete("aiEvents", event._id);
  }
  return { deleted: stale.length };
}
