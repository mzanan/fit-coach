import type { Infer } from "convex/values";
import { nextReplyQueue } from "@/lib/ai/replyQueue";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { env, type MutationCtx } from "../_generated/server";
import type { replyQueue, replyQueueSetting } from "../schema";
import { coachAgent } from "./coachAgent";
import { endDeadJobs, valkeyReplyQueue } from "./valkeyQueue";

export type ApprovalDecisions = Parameters<
  typeof coachAgent.respondToToolCallApprovals
>[1]["decisions"];

export type ReplyQueueName = Infer<typeof replyQueue>;

export type ReplyQueueSetting = Infer<typeof replyQueueSetting>;

export interface ReplyQueue {
  start(
    ctx: MutationCtx,
    turn: Doc<"coachTurns">,
    prompt: string,
  ): Promise<{ messageId: string; order: number }>;
  continueAfterApproval(
    ctx: MutationCtx,
    turn: Doc<"coachTurns">,
    decisions: ApprovalDecisions,
  ): Promise<void>;
  retry(ctx: MutationCtx, turn: Doc<"coachTurns">): Promise<boolean>;
  recover(ctx: MutationCtx, turn: Doc<"coachTurns">): Promise<boolean>;
  stop(ctx: MutationCtx, turn: Doc<"coachTurns">): Promise<void>;
  clear(ctx: MutationCtx, userId: Id<"users">): Promise<void>;
}

const convexReplyQueue: ReplyQueue = {
  async start(ctx, turn, prompt) {
    const { messageId, message } = await coachAgent.saveMessage(ctx, {
      threadId: turn.threadId,
      userId: turn.userId,
      prompt,
      generate: internal.coach.respond.respond,
    });
    return { messageId, order: message.order };
  },
  async continueAfterApproval(ctx, turn, decisions) {
    await coachAgent.respondToToolCallApprovals(ctx, {
      threadId: turn.threadId,
      decisions,
      generate: internal.coach.respond.respond,
    });
  },
  async retry(ctx, turn) {
    if (!turn.runId) return false;
    return await coachAgent.retryGeneration(ctx, {
      threadId: turn.threadId,
      promptMessageId: turn.runId,
    });
  },
  async recover(ctx, turn) {
    return await convexReplyQueue.retry(ctx, turn);
  },
  async stop() {},
  async clear() {},
};

export function replyQueueOf(turn: Doc<"coachTurns">): ReplyQueue {
  return turn.queue === "valkey" ? valkeyReplyQueue : convexReplyQueue;
}

export async function chooseReplyQueue(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<ReplyQueueName> {
  const user = await ctx.db.get("users", userId);
  const setting = user?.coachQueue ?? defaultSetting();
  const last = await ctx.db
    .query("coachTurns")
    .withIndex("by_user_started", (q) => q.eq("userId", userId))
    .order("desc")
    .first();
  return nextReplyQueue(setting, last?.queue ?? null);
}

function defaultSetting(): ReplyQueueSetting {
  const value = env.COACH_QUEUE;
  return value === "valkey" || value === "alternate" ? value : "convex";
}

export async function clearReplyQueues(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  await convexReplyQueue.clear(ctx, userId);
  await valkeyReplyQueue.clear(ctx, userId);
}

export async function endDeadQueueJobs(
  ctx: MutationCtx,
  now: number,
): Promise<Doc<"coachTurns">[]> {
  return await endDeadJobs(ctx, now);
}
