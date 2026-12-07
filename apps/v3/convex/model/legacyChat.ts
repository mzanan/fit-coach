import {
  listMessages,
  saveMessages,
  type MessageDoc,
  type SaveMessagesArgs,
} from "@convex-dev/agent";
import type { ModelMessage } from "ai";
import type { PaginationOptions } from "convex/server";
import { ConvexError, v, type Infer } from "convex/values";
import { components } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { currentThreadId, ensureThreadId } from "./coachThreads";

export const LEGACY_CHAT_NAMESPACE = "legacyImport";

const LEGACY_KEY_PREFIX = "legacy-coach:";

export const BLOCKED_BY_NEWER =
  "The coach thread already has messages from v3; importing would place older history after them";

export const legacyChatMessage = v.object({
  legacyId: v.string(),
  createdAt: v.number(),
  messages: v.string(),
});

export const legacyChatExchange = v.object({
  prompt: v.optional(legacyChatMessage),
  reply: v.optional(legacyChatMessage),
});

export type LegacyChatMessage = Infer<typeof legacyChatMessage>;

export type LegacyChatExchange = Infer<typeof legacyChatExchange>;

export interface ChatImportReport {
  inserted: number;
  unchanged: number;
  skipped: { key: string; reason: string }[];
}

export interface LegacyChatMetadata {
  legacyId: string;
  createdAt: number;
}

export function legacyChatKey(legacyId: string): string {
  return `${LEGACY_KEY_PREFIX}${legacyId}`;
}

export function legacyMetadataOf(
  doc: Pick<MessageDoc, "providerMetadata">,
): LegacyChatMetadata | null {
  const found = doc.providerMetadata?.[LEGACY_CHAT_NAMESPACE];
  if (
    !found ||
    typeof found.legacyId !== "string" ||
    typeof found.createdAt !== "number"
  )
    return null;
  return { legacyId: found.legacyId, createdAt: found.createdAt };
}

function parseMessages(text: string): ModelMessage[] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) && parsed.length
      ? (parsed as ModelMessage[])
      : null;
  } catch {
    return null;
  }
}

async function newestIsForeign(
  ctx: MutationCtx,
  threadId: string,
): Promise<boolean> {
  const newest = await listMessages(ctx, components.agent, {
    threadId,
    paginationOpts: { numItems: 1, cursor: null },
  });
  const doc = newest.page[0];
  return doc !== undefined && legacyMetadataOf(doc) === null;
}

type Anchor = Pick<SaveMessagesArgs, "order" | "promptMessageId">;

export async function importLegacyChat(
  ctx: MutationCtx,
  userId: Id<"users">,
  exchanges: LegacyChatExchange[],
): Promise<ChatImportReport> {
  if (!(await ctx.db.get("users", userId)))
    throw new ConvexError(`User ${userId} not found`);
  const threadId = await ensureThreadId(ctx, userId);
  const blocked = await newestIsForeign(ctx, threadId);
  const report: ChatImportReport = { inserted: 0, unchanged: 0, skipped: [] };

  const save = async (
    item: LegacyChatMessage,
    anchor: Anchor,
  ): Promise<MessageDoc[] | null> => {
    const idempotencyKey = legacyChatKey(item.legacyId);
    const earlier = await ctx.runQuery(
      components.agent.messages.getSavedMessages,
      { threadId, userId, idempotencyKey },
    );
    if (earlier) {
      report.unchanged += 1;
      return earlier;
    }
    if (blocked) {
      report.skipped.push({ key: item.legacyId, reason: BLOCKED_BY_NEWER });
      return null;
    }
    const messages = parseMessages(item.messages);
    if (!messages) {
      report.skipped.push({
        key: item.legacyId,
        reason: "The messages are not a JSON array of model messages",
      });
      return null;
    }
    const metadata = {
      providerMetadata: {
        [LEGACY_CHAT_NAMESPACE]: {
          legacyId: item.legacyId,
          createdAt: item.createdAt,
        },
      },
    };
    try {
      const saved = await saveMessages(ctx, components.agent, {
        threadId,
        userId,
        idempotencyKey,
        messages,
        metadata: messages.map(() => metadata),
        ...anchor,
      });
      report.inserted += 1;
      return saved.messages;
    } catch (error) {
      report.skipped.push({
        key: item.legacyId,
        reason: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  };

  for (const { prompt, reply } of exchanges) {
    const asked = prompt ? await save(prompt, {}) : null;
    if (!reply) continue;
    await save(
      reply,
      asked?.[0] ? { promptMessageId: asked[0]._id } : { order: "next" },
    );
  }
  return report;
}

export async function legacyChatPage(
  ctx: QueryCtx,
  userId: Id<"users">,
  paginationOpts: PaginationOptions,
): Promise<{ page: string[]; isDone: boolean; continueCursor: string }> {
  const threadId = await currentThreadId(ctx, userId);
  if (!threadId) return { page: [], isDone: true, continueCursor: "" };
  const result = await listMessages(ctx, components.agent, {
    threadId,
    paginationOpts,
  });
  return {
    page: result.page.flatMap((doc) => {
      const found = legacyMetadataOf(doc);
      return found ? [found.legacyId] : [];
    }),
    isDone: result.isDone,
    continueCursor: result.continueCursor,
  };
}
