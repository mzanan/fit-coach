import { jobAlive } from "@/lib/ai/replyQueue";
import {
  COACH_RECOVER_BATCH,
  VALKEY_HEARTBEAT_DEAD_MS,
  VALKEY_QUEUE_GRACE_MS,
} from "@/lib/ai/limits";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { coachAgent } from "./coachAgent";
import type { ReplyQueue } from "./replyQueue";
import { recoverOpenStep } from "./workerJobs";

const OPEN_JOB_STATES = ["new", "queued", "claimed"] as const;

const DEAD_JOB_ERROR = "No worker heartbeat";

const LIVENESS = {
  queueGraceMs: VALKEY_QUEUE_GRACE_MS,
  heartbeatDeadMs: VALKEY_HEARTBEAT_DEAD_MS,
};

export async function jobsOfTurn(
  ctx: QueryCtx,
  turnId: Id<"coachTurns">,
): Promise<Doc<"coachJobs">[]> {
  return await ctx.db
    .query("coachJobs")
    .withIndex("by_turn", (q) => q.eq("turnId", turnId))
    .collect();
}

export function isOpenJob(job: Doc<"coachJobs">): boolean {
  return (OPEN_JOB_STATES as readonly string[]).includes(job.state);
}

async function enqueue(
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

export async function deleteLiveRows(
  ctx: MutationCtx,
  jobId: Id<"coachJobs">,
): Promise<void> {
  const rows = await ctx.db
    .query("coachLive")
    .withIndex("by_job", (q) => q.eq("jobId", jobId))
    .collect();
  for (const row of rows) await ctx.db.delete("coachLive", row._id);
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

async function cancelOpenJobs(
  ctx: MutationCtx,
  turnId: Id<"coachTurns">,
): Promise<void> {
  for (const job of await jobsOfTurn(ctx, turnId)) {
    if (isOpenJob(job)) await endJob(ctx, job, "cancelled");
  }
}

async function deleteByUser(
  ctx: MutationCtx,
  table: "coachJobs" | "coachLive" | "coachCalls",
  userId: Id<"users">,
): Promise<void> {
  const rows = await ctx.db
    .query(table)
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of rows) await ctx.db.delete(table, row._id);
}

export async function endDeadJobs(
  ctx: MutationCtx,
  now: number,
): Promise<Doc<"coachTurns">[]> {
  const turnIds = new Set<Id<"coachTurns">>();
  for (const state of OPEN_JOB_STATES) {
    const jobs = await ctx.db
      .query("coachJobs")
      .withIndex("by_state_created", (q) =>
        q.eq("state", state).lt("createdAt", now - VALKEY_QUEUE_GRACE_MS),
      )
      .take(COACH_RECOVER_BATCH);
    for (const job of jobs) {
      if (jobAlive(job, now, LIVENESS)) continue;
      await endJob(ctx, job, "failed", DEAD_JOB_ERROR);
      turnIds.add(job.turnId);
    }
  }
  const turns = [];
  for (const turnId of turnIds) {
    const turn = await ctx.db.get("coachTurns", turnId);
    if (turn && turn.endedAt === undefined && turn.queue === "valkey") {
      turns.push(turn);
    }
  }
  return turns;
}

export const valkeyReplyQueue: ReplyQueue = {
  async start(ctx, turn, prompt) {
    const { messageId, message } = await coachAgent.saveMessage(ctx, {
      threadId: turn.threadId,
      userId: turn.userId,
      prompt,
    });
    await enqueue(ctx, turn, "prompt", messageId);
    return { messageId, order: message.order };
  },
  async continueAfterApproval(ctx, turn, decisions) {
    const { messageId } = await coachAgent.respondToToolCallApprovals(ctx, {
      threadId: turn.threadId,
      decisions,
    });
    await enqueue(ctx, turn, "approval", messageId);
  },
  async retry(ctx, turn) {
    if (!turn.runId) return false;
    await cancelOpenJobs(ctx, turn._id);
    for (const job of await jobsOfTurn(ctx, turn._id)) {
      await recoverOpenStep(ctx, job, turn.userId);
    }
    await enqueue(ctx, turn, "prompt", turn.runId);
    return true;
  },
  async recover(ctx, turn) {
    const now = Date.now();
    const open = (await jobsOfTurn(ctx, turn._id)).filter(isOpenJob);
    return open.some((job) => jobAlive(job, now, LIVENESS));
  },
  async stop(ctx, turn) {
    await cancelOpenJobs(ctx, turn._id);
  },
  async clear(ctx, userId) {
    await deleteByUser(ctx, "coachLive", userId);
    await deleteByUser(ctx, "coachJobs", userId);
    await deleteByUser(ctx, "coachCalls", userId);
  },
};
