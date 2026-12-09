import { v } from "convex/values";
import { VALKEY_RECLAIM_IDLE_MS } from "@/lib/ai/limits";
import {
  isDuplicateDelivery,
  isLiveValkeyTurn,
  isOpenJob,
  parseStepMessages,
} from "@/lib/ai/replyQueue";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { workerMutation, workerQuery } from "../functions";
import { endJob, jobsOfTurn } from "../model/coachJobs";
import { deleteLiveRows, writeLiveText } from "../model/coachLive";
import { pendingApprovals } from "../model/coachSend";
import { assertTextSize, STEP_MAX_BYTES } from "../model/jsonSize";
import {
  fencedJob,
  recoverOpenStep,
  saveJobStep,
  type StepMessages,
} from "../model/workerJobs";

const PENDING_BATCH = 50;

async function runSuperseded(
  ctx: MutationCtx,
  job: Doc<"coachJobs">,
  threadId: string,
): Promise<boolean> {
  if ((await pendingApprovals(ctx, threadId)).length > 0) return true;
  return (await jobsOfTurn(ctx, job.turnId)).some(
    (other) => other._creationTime > job._creationTime,
  );
}

async function endOrphanedJob(
  ctx: MutationCtx,
  jobId: Id<"coachJobs">,
  attempt: number,
): Promise<void> {
  const job = await ctx.db.get("coachJobs", jobId);
  if (job?.state === "claimed" && job.attempt === attempt) {
    await endJob(ctx, job, "cancelled");
  }
}

export const pending = workerQuery({
  args: {},
  handler: async (ctx): Promise<Id<"coachJobs">[]> => {
    const rows = await ctx.db
      .query("coachJobs")
      .withIndex("by_state_created", (q) => q.eq("state", "new"))
      .take(PENDING_BATCH);
    return rows.map((row) => row._id);
  },
});

export const markQueued = workerMutation({
  args: { jobId: v.id("coachJobs") },
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get("coachJobs", jobId);
    if (job?.state !== "new") return;
    await ctx.db.patch("coachJobs", jobId, {
      state: "queued",
      queuedAt: Date.now(),
    });
  },
});

export const claim = workerMutation({
  args: { jobId: v.id("coachJobs"), entryId: v.string() },
  handler: async (ctx, { jobId, entryId }) => {
    const job = await ctx.db.get("coachJobs", jobId);
    if (!job || !isOpenJob(job)) return null;
    const now = Date.now();
    if (isDuplicateDelivery(job, entryId, now, VALKEY_RECLAIM_IDLE_MS)) {
      return null;
    }
    const turn = await ctx.db.get("coachTurns", job.turnId);
    if (!turn || !isLiveValkeyTurn(turn)) {
      await endJob(ctx, job, "cancelled");
      return null;
    }
    if (await runSuperseded(ctx, job, turn.threadId)) {
      await endJob(ctx, job, "done");
      return null;
    }
    const attempt = job.attempt + 1;
    await ctx.db.patch("coachJobs", jobId, {
      state: "claimed",
      attempt,
      entryId,
      claimedAt: now,
      heartbeatAt: now,
      queuedAt: job.queuedAt ?? now,
    });
    const steps = await recoverOpenStep(ctx, job, turn.userId);
    return {
      attempt,
      steps,
      kind: job.kind,
      threadId: job.threadId,
      promptMessageId: job.promptMessageId,
    };
  },
});

export const progress = workerMutation({
  args: {
    jobId: v.id("coachJobs"),
    attempt: v.number(),
    text: v.optional(v.string()),
  },
  handler: async (ctx, { jobId, attempt, text }) => {
    const fenced = await fencedJob(ctx, jobId, attempt);
    if (!fenced) return { cancelled: true };
    const { job } = fenced;
    const now = Date.now();
    await ctx.db.patch("coachJobs", jobId, {
      heartbeatAt: now,
      firstTokenAt: job.firstTokenAt ?? (text ? now : undefined),
    });
    if (text !== undefined) await writeLiveText(ctx, job, text, now);
    return { cancelled: false };
  },
});

export const saveStep = workerMutation({
  args: {
    jobId: v.id("coachJobs"),
    attempt: v.number(),
    stepIndex: v.number(),
    messages: v.string(),
  },
  handler: async (ctx, { jobId, attempt, stepIndex, messages }) => {
    const fenced = await fencedJob(ctx, jobId, attempt);
    if (!fenced) return { cancelled: true };
    const { job, turn } = fenced;
    await saveJobStep(
      ctx,
      job,
      turn.userId,
      stepIndex,
      parseStepMessages(
        assertTextSize("Step", messages, STEP_MAX_BYTES),
      ) as StepMessages,
    );
    await deleteLiveRows(ctx, jobId);
    await ctx.db.patch("coachJobs", jobId, {
      heartbeatAt: Date.now(),
      steps: Math.max(job.steps ?? 0, stepIndex + 1),
    });
    return { cancelled: false };
  },
});

export const complete = workerMutation({
  args: {
    jobId: v.id("coachJobs"),
    attempt: v.number(),
    outcome: v.union(
      v.literal("answered"),
      v.literal("awaiting"),
      v.literal("failed"),
    ),
    reason: v.string(),
  },
  handler: async (
    ctx,
    { jobId, attempt, outcome: reported, reason },
  ): Promise<boolean> => {
    const fenced = await fencedJob(ctx, jobId, attempt);
    if (!fenced) {
      await endOrphanedJob(ctx, jobId, attempt);
      return false;
    }
    const { job, turn } = fenced;
    const awaiting =
      reported === "awaiting" &&
      ((await pendingApprovals(ctx, turn.threadId)).length > 0 ||
        (await jobsOfTurn(ctx, turn._id)).some(
          (other) => other._id !== job._id && isOpenJob(other),
        ));
    if (awaiting) {
      await endJob(ctx, job, "done");
      return true;
    }
    const outcome = reported === "failed" ? "failed" : "answered";
    await endJob(
      ctx,
      job,
      outcome === "answered" ? "done" : "failed",
      outcome === "failed" ? reason : undefined,
    );
    await ctx.db.patch("coachTurns", turn._id, {
      endedAt: Date.now(),
      outcome,
    });
    await ctx.scheduler.runAfter(0, internal.coach.turns.finish, {
      turnId: turn._id,
      reason,
    });
    return true;
  },
});
