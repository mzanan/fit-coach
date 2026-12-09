import { isOpenJob } from "@/lib/ai/replyQueue";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { deleteLiveRows } from "./coachLive";

export async function jobsOfTurn(
  ctx: QueryCtx,
  turnId: Id<"coachTurns">,
): Promise<Doc<"coachJobs">[]> {
  return await ctx.db
    .query("coachJobs")
    .withIndex("by_turn", (q) => q.eq("turnId", turnId))
    .collect();
}

export async function createJob(
  ctx: MutationCtx,
  turn: Doc<"coachTurns">,
  kind: Doc<"coachJobs">["kind"],
  promptMessageId: string,
): Promise<Id<"coachJobs">> {
  return await ctx.db.insert("coachJobs", {
    userId: turn.userId,
    turnId: turn._id,
    threadId: turn.threadId,
    kind,
    promptMessageId,
    state: "new",
    attempt: 0,
    createdAt: Date.now(),
  });
}

export async function endJob(
  ctx: MutationCtx,
  job: Doc<"coachJobs">,
  state: "done" | "failed" | "cancelled",
  error?: string,
): Promise<void> {
  await ctx.db.patch("coachJobs", job._id, {
    state,
    endedAt: Date.now(),
    error,
  });
  await deleteLiveRows(ctx, job._id);
}

export async function cancelOpenJobs(
  ctx: MutationCtx,
  turnId: Id<"coachTurns">,
): Promise<void> {
  for (const job of await jobsOfTurn(ctx, turnId)) {
    if (isOpenJob(job)) await endJob(ctx, job, "cancelled");
  }
}
