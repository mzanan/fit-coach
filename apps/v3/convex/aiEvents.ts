import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { userMutation, userQuery } from "./functions";
import {
  aiEventKind,
  RECENT_AI_EVENTS_LIMIT,
  type AiEventKind,
} from "./model/aiEvents";
import { assertTextSize, serializeJson } from "./model/jsonSize";
import type { UserMutationCtx } from "./model/writeContext";

export interface AiEventView {
  _id: Id<"aiEvents">;
  provider: string | null;
  model: string | null;
  kind: AiEventKind;
  detail: string | null;
  createdAt: number;
}

async function insertEvent(
  ctx: UserMutationCtx,
  kind: AiEventKind,
  opts: { provider?: string; model?: string; detail?: string },
): Promise<void> {
  await ctx.db.insert("aiEvents", {
    userId: ctx.user._id,
    createdAt: Date.now(),
    kind,
    provider: opts.provider,
    model: opts.model,
    detail:
      opts.detail === undefined
        ? undefined
        : assertTextSize("AI event detail", opts.detail),
  });
}

export const log = userMutation({
  args: {
    kind: aiEventKind,
    provider: v.optional(v.string()),
    model: v.optional(v.string()),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, { kind, ...opts }) => {
    await insertEvent(ctx, kind, opts);
  },
});

export const logExchange = userMutation({
  args: {
    provider: v.string(),
    model: v.string(),
    detail: v.object({
      messageId: v.string(),
      promptHash: v.string(),
      promptChars: v.number(),
      inputTokens: v.optional(v.number()),
      outputTokens: v.optional(v.number()),
      totalTokens: v.optional(v.number()),
      prompt: v.optional(v.string()),
      tools: v.optional(v.array(v.string())),
    }),
  },
  handler: async (ctx, { provider, model, detail }) => {
    await insertEvent(ctx, "exchange", {
      provider,
      model,
      detail: serializeJson("Exchange detail", detail),
    });
  },
});

export const recent = userQuery({
  args: {},
  handler: async (ctx): Promise<AiEventView[]> => {
    const rows = await ctx.db
      .query("aiEvents")
      .withIndex("by_user_created", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(RECENT_AI_EVENTS_LIMIT);
    return rows.map((row) => ({
      _id: row._id,
      provider: row.provider ?? null,
      model: row.model ?? null,
      kind: row.kind as AiEventKind,
      detail: row.detail ?? null,
      createdAt: row.createdAt,
    }));
  },
});
