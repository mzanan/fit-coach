import {
  isLiveValkeyTurn,
  isOpenJob,
  jobAlive,
  OPEN_JOB_STATES,
} from "@/lib/ai/replyQueue";
import {
  COACH_RECOVER_BATCH,
  VALKEY_HEARTBEAT_DEAD_MS,
  VALKEY_QUEUE_GRACE_MS,
} from "@/lib/ai/limits";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { coachAgent } from "./coachAgent";
import { cancelOpenJobs, createJob, endJob, jobsOfTurn } from "./coachJobs";
import type { ReplyQueue } from "./replyQueue";
import { recoverOpenStep } from "./workerJobs";

const DEAD_JOB_ERROR = "No worker heartbeat";

const LIVENESS = {
  queueGraceMs: VALKEY_QUEUE_GRACE_MS,
  heartbeatDeadMs: VALKEY_HEARTBEAT_DEAD_MS,
};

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
    if (turn && isLiveValkeyTurn(turn)) turns.push(turn);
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
    await createJob(ctx, turn, "prompt", messageId);
    return { messageId, order: message.order };
  },
  async continueAfterApproval(ctx, turn, decisions) {
    const { messageId } = await coachAgent.respondToToolCallApprovals(ctx, {
      threadId: turn.threadId,
      decisions,
    });
    await createJob(ctx, turn, "approval", messageId);
  },
  async retry(ctx, turn) {
    if (!turn.runId) return false;
    await cancelOpenJobs(ctx, turn._id);
    for (const job of await jobsOfTurn(ctx, turn._id)) {
      await recoverOpenStep(ctx, job, turn.userId);
    }
    await createJob(ctx, turn, "prompt", turn.runId);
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
