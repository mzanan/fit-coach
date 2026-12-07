import type { MessageDoc } from "@convex-dev/agent";
import type { PaginationResult } from "convex/server";
import { components } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

const MESSAGE_PAGE = 100;

export async function messageById(
  ctx: QueryCtx,
  threadId: string,
  messageId: string,
): Promise<MessageDoc | null> {
  const [message] = await ctx.runQuery(
    components.agent.messages.getMessagesByIds,
    { messageIds: [messageId], threadId },
  );
  return message ?? null;
}

export async function messagesAtOrder(
  ctx: QueryCtx,
  threadId: string,
  order: number,
): Promise<MessageDoc[]> {
  const found: MessageDoc[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: PaginationResult<MessageDoc> = await ctx.runQuery(
      components.agent.messages.listMessagesByThreadId,
      {
        threadId,
        order: "desc",
        paginationOpts: { numItems: MESSAGE_PAGE, cursor },
      },
    );
    found.push(...page.page.filter((message) => message.order === order));
    const last = page.page.at(-1);
    if (page.isDone || !last || last.order < order) break;
    cursor = page.continueCursor;
  }
  return found.sort((a, b) => a.stepOrder - b.stepOrder);
}

export async function recentMessages(
  ctx: QueryCtx,
  threadId: string,
  count: number,
): Promise<MessageDoc[]> {
  const page = await ctx.runQuery(
    components.agent.messages.listMessagesByThreadId,
    {
      threadId,
      order: "desc",
      paginationOpts: { numItems: count, cursor: null },
    },
  );
  return [...page.page].reverse();
}

export async function turnAtOrder(
  ctx: QueryCtx,
  threadId: string,
  order: number,
): Promise<Doc<"coachTurns"> | null> {
  return await ctx.db
    .query("coachTurns")
    .withIndex("by_thread_order", (q) =>
      q.eq("threadId", threadId).eq("order", order),
    )
    .order("desc")
    .first();
}

export async function turnOfMessage(
  ctx: QueryCtx,
  threadId: string,
  messageId: string,
): Promise<Doc<"coachTurns"> | null> {
  const message = await messageById(ctx, threadId, messageId);
  return message ? await turnAtOrder(ctx, threadId, message.order) : null;
}

export async function latestTurns(
  ctx: QueryCtx,
  userId: Id<"users">,
  count: number,
): Promise<Doc<"coachTurns">[]> {
  return await ctx.db
    .query("coachTurns")
    .withIndex("by_user_started", (q) => q.eq("userId", userId))
    .order("desc")
    .take(count);
}
