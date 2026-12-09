import { recoveredStepMessages } from "@/lib/ai/recoveredStep";
import { isLiveValkeyTurn, stepIdempotencyKey } from "@/lib/ai/replyQueue";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { stepCalls } from "./coachCalls";
import { coachAgent } from "./coachAgent";

export interface FencedJob {
  job: Doc<"coachJobs">;
  turn: Doc<"coachTurns">;
}

export type StepMessages = Parameters<
  typeof coachAgent.saveMessages
>[1]["messages"];

export async function fencedJob(
  ctx: QueryCtx,
  jobId: Id<"coachJobs">,
  attempt: number,
): Promise<FencedJob | null> {
  const job = await ctx.db.get("coachJobs", jobId);
  if (!job || job.state !== "claimed" || job.attempt !== attempt) return null;
  const turn = await ctx.db.get("coachTurns", job.turnId);
  if (!turn || !isLiveValkeyTurn(turn)) return null;
  return { job, turn };
}

export async function saveJobStep(
  ctx: MutationCtx,
  job: Doc<"coachJobs">,
  userId: Id<"users">,
  stepIndex: number,
  messages: StepMessages,
): Promise<void> {
  await coachAgent.saveMessages(ctx, {
    threadId: job.threadId,
    userId,
    promptMessageId: job.promptMessageId,
    messages,
    idempotencyKey: stepIdempotencyKey(job._id, stepIndex),
    skipEmbeddings: true,
  });
}

export async function recoverOpenStep(
  ctx: MutationCtx,
  job: Doc<"coachJobs">,
  userId: Id<"users">,
): Promise<number> {
  const steps = job.steps ?? 0;
  const calls = await stepCalls(ctx, job._id, steps);
  if (!calls.length) return steps;
  await saveJobStep(ctx, job, userId, steps, recoveredStepMessages(calls));
  await ctx.db.patch("coachJobs", job._id, { steps: steps + 1 });
  return steps + 1;
}
