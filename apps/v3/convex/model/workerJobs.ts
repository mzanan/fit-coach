import { recoveredStepMessages } from "@/lib/ai/recoveredStep";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { coachAgent } from "./coachAgent";

export interface FencedJob {
  job: Doc<"coachJobs">;
  turn: Doc<"coachTurns">;
}

export async function fencedJob(
  ctx: QueryCtx,
  jobId: Id<"coachJobs">,
  attempt: number,
): Promise<FencedJob | null> {
  const job = await ctx.db.get("coachJobs", jobId);
  if (!job || job.state !== "claimed" || job.attempt !== attempt) return null;
  const turn = await ctx.db.get("coachTurns", job.turnId);
  if (!turn || turn.endedAt !== undefined || turn.queue !== "valkey") {
    return null;
  }
  return { job, turn };
}

export async function recoverOpenStep(
  ctx: MutationCtx,
  job: Doc<"coachJobs">,
  userId: Id<"users">,
): Promise<number> {
  const steps = job.steps ?? 0;
  const calls = await ctx.db
    .query("coachCalls")
    .withIndex("by_job_step_call", (q) =>
      q.eq("jobId", job._id).eq("stepIndex", steps),
    )
    .collect();
  if (!calls.length) return steps;
  await coachAgent.saveMessages(ctx, {
    threadId: job.threadId,
    userId,
    promptMessageId: job.promptMessageId,
    messages: recoveredStepMessages(calls),
    idempotencyKey: `valkey:${job._id}:${steps}`,
    skipEmbeddings: true,
  });
  await ctx.db.patch("coachJobs", job._id, { steps: steps + 1 });
  return steps + 1;
}
