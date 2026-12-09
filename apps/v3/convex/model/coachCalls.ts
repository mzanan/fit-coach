import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export async function stepCalls(
  ctx: QueryCtx,
  jobId: Id<"coachJobs">,
  stepIndex: number,
): Promise<Doc<"coachCalls">[]> {
  return await ctx.db
    .query("coachCalls")
    .withIndex("by_job_step_call", (q) =>
      q.eq("jobId", jobId).eq("stepIndex", stepIndex),
    )
    .collect();
}

export async function journaledCall(
  ctx: QueryCtx,
  jobId: Id<"coachJobs">,
  stepIndex: number,
  toolCallId: string,
): Promise<Doc<"coachCalls"> | null> {
  return await ctx.db
    .query("coachCalls")
    .withIndex("by_job_step_call", (q) =>
      q
        .eq("jobId", jobId)
        .eq("stepIndex", stepIndex)
        .eq("toolCallId", toolCallId),
    )
    .unique();
}

export async function recordCall(
  ctx: MutationCtx,
  call: Omit<Doc<"coachCalls">, "_id" | "_creationTime" | "createdAt">,
): Promise<void> {
  await ctx.db.insert("coachCalls", { ...call, createdAt: Date.now() });
}
