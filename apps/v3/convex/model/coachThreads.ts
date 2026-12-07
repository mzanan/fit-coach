import { createThread, type ThreadDoc } from "@convex-dev/agent";
import type { PaginationResult } from "convex/server";
import { components } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

const THREAD_PAGE = 50;

export async function userThreadIds(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page: PaginationResult<ThreadDoc> = await ctx.runQuery(
      components.agent.threads.listThreadsByUserId,
      {
        userId,
        order: "desc",
        paginationOpts: { numItems: THREAD_PAGE, cursor },
      },
    );
    ids.push(...page.page.map((thread) => thread._id));
    if (page.isDone) return ids;
    cursor = page.continueCursor;
  }
}

export async function currentThreadId(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string | null> {
  const page = await ctx.runQuery(
    components.agent.threads.listThreadsByUserId,
    { userId, order: "desc", paginationOpts: { numItems: 1, cursor: null } },
  );
  return page.page[0]?._id ?? null;
}

export async function ensureThreadId(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<string> {
  return (
    (await currentThreadId(ctx, userId)) ??
    (await createThread(ctx, components.agent, { userId }))
  );
}

export async function deleteUserThreads(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  for (const threadId of await userThreadIds(ctx, userId)) {
    await ctx.runMutation(components.agent.threads.deleteAllForThreadIdAsync, {
      threadId,
    });
  }
}
