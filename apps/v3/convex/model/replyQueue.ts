import {
  nextReplyQueue,
  replyQueueSettingOf,
  type ReplyQueueName,
} from "@/lib/ai/replyQueue";
import type { Doc, Id } from "../_generated/dataModel";
import { env, type MutationCtx } from "../_generated/server";
import type { coachAgent } from "./coachAgent";
import { convexReplyQueue } from "./convexReplyQueue";
import { endDeadJobs, valkeyReplyQueue } from "./valkeyQueue";

export type ApprovalDecisions = Parameters<
  typeof coachAgent.respondToToolCallApprovals
>[1]["decisions"];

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

export function replyQueueOf(turn: Doc<"coachTurns">): ReplyQueue {
  return turn.queue === "valkey" ? valkeyReplyQueue : convexReplyQueue;
}

export async function chooseReplyQueue(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<ReplyQueueName> {
  const user = await ctx.db.get("users", userId);
  const setting = user?.coachQueue ?? replyQueueSettingOf(env.COACH_QUEUE);
  const last = await ctx.db
    .query("coachTurns")
    .withIndex("by_user_started", (q) => q.eq("userId", userId))
    .order("desc")
    .first();
  return nextReplyQueue(setting, last?.queue ?? null);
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
