import { ConvexError } from "convex/values";
import {
  pendingApprovalCalls,
  type PendingApprovalCall,
} from "@/lib/ai/coachTurnParts";
import {
  COACH_MAX_TURNS_PER_HOUR,
  COACH_TURN_STALE_MS,
  COACH_TURN_WINDOW_MS,
} from "@/lib/ai/limits";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { latestTurns, messagesAtOrder } from "./coachMessages";
import { chooseReplyQueue, replyQueueOf } from "./replyQueue";

export const COACH_BUSY =
  "The coach is still answering. Wait for the answer or stop it first.";

export const OPEN_TURN_LOOKBACK = 5;

export function isOpenTurn(turn: Doc<"coachTurns">, now = Date.now()) {
  return (
    turn.endedAt === undefined && now - turn.startedAt < COACH_TURN_STALE_MS
  );
}

export async function openTurn(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"coachTurns"> | null> {
  const now = Date.now();
  return (
    (await latestTurns(ctx, userId, OPEN_TURN_LOOKBACK)).find((turn) =>
      isOpenTurn(turn, now),
    ) ?? null
  );
}

export async function latestThreadTurn(
  ctx: QueryCtx,
  threadId: string,
): Promise<Doc<"coachTurns"> | null> {
  return await ctx.db
    .query("coachTurns")
    .withIndex("by_thread_order", (q) => q.eq("threadId", threadId))
    .order("desc")
    .first();
}

export async function pendingApprovals(
  ctx: QueryCtx,
  threadId: string,
): Promise<PendingApprovalCall[]> {
  const latest = await latestThreadTurn(ctx, threadId);
  if (!latest || latest.endedAt !== undefined || latest.order === undefined) {
    return [];
  }
  const messages = await messagesAtOrder(ctx, threadId, latest.order);
  return pendingApprovalCalls(
    messages.map((message) => ({ message: message.message })),
  );
}

export async function assertCanSend(
  ctx: QueryCtx,
  userId: Id<"users">,
  threadId: string | null,
): Promise<void> {
  const open = await openTurn(ctx, userId);
  if (!open) return;
  const waiting =
    threadId !== null && (await pendingApprovals(ctx, threadId)).length > 0;
  if (!waiting) throw new ConvexError(COACH_BUSY);
}

export async function turnLimitReached(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<boolean> {
  const since = Date.now() - COACH_TURN_WINDOW_MS;
  const recent = await ctx.db
    .query("coachTurns")
    .withIndex("by_user_started", (q) =>
      q.eq("userId", userId).gt("startedAt", since),
    )
    .take(COACH_MAX_TURNS_PER_HOUR);
  return recent.length >= COACH_MAX_TURNS_PER_HOUR;
}

export interface TurnFlags {
  summary?: boolean;
  hiddenPrompt?: boolean;
  limited?: boolean;
  analyticsConsent: boolean;
}

export async function insertTurn(
  ctx: MutationCtx,
  userId: Id<"users">,
  threadId: string,
  flags: TurnFlags,
): Promise<Id<"coachTurns">> {
  return await ctx.db.insert("coachTurns", {
    userId,
    threadId,
    startedAt: Date.now(),
    queue: await chooseReplyQueue(ctx, userId),
    ...flags,
  });
}

export async function promptTurn(
  ctx: MutationCtx,
  turnId: Id<"coachTurns">,
  prompt: string,
): Promise<string> {
  const turn = await ctx.db.get("coachTurns", turnId);
  if (!turn) throw new ConvexError("The coach turn is gone");
  const { messageId, order } = await replyQueueOf(turn).start(
    ctx,
    turn,
    prompt,
  );
  await ctx.db.patch("coachTurns", turnId, { runId: messageId, order });
  return messageId;
}
