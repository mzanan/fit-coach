import { v } from "convex/values";
import { coachInstructions } from "@/lib/ai/coachInstructions";
import {
  deterministicSnapshotReply,
  NO_TOOLS_REPLY,
} from "@/lib/ai/coachReplyText";
import {
  detectReplyLanguage,
  SUMMARY_FALLBACK_ASK,
  summaryQuestion,
} from "@/lib/ai/coachSideCalls";
import { TURN_LIMIT_TEXT } from "@/lib/ai/limits";
import { canWriteMealsWith, toolsRoutingWith } from "@/lib/ai/modelCatalog";
import {
  coachMaxOutputTokens,
  gatewayReasoning,
  reasoningOptions,
  resolveModel,
} from "@/lib/ai/models";
import { staticReplyModel } from "@/lib/ai/staticReplyModel";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { internalSystemAction } from "../functions";
import { aiCallTelemetry, flushAiTelemetry } from "../model/aiTelemetry";
import { catalogSources } from "../model/catalogSources";
import { coachAgent } from "../model/coachAgent";
import { coachTools } from "../model/coachTools";
import { loadModelRef } from "../model/modelRef";
import type { TurnContext } from "./reads";
import type { PromptTurn } from "./turns";

async function staticTurn(
  ctx: ActionCtx,
  turnId: Id<"coachTurns">,
  text: string,
) {
  await ctx.runMutation(internal.coach.turns.markRuleBased, { turnId });
  return { model: staticReplyModel(text), tools: {} };
}

type PrepareCall = NonNullable<
  NonNullable<Parameters<typeof coachAgent.generateAction>[0]>["prepareCall"]
>;

const prepareCoachCall: PrepareCall = async (
  jobCtx,
  { threadId, promptMessageId },
) => {
  const ctx = jobCtx as unknown as ActionCtx;
  const turn: PromptTurn | null = await ctx.runQuery(
    internal.coach.turns.forPrompt,
    {
      threadId,
      promptMessageId,
    },
  );
  if (!turn) throw new Error("The coach turn has no record");
  if (turn.limited) return await staticTurn(ctx, turn.turnId, TURN_LIMIT_TEXT);
  const ref = await loadModelRef(ctx, turn.userId);
  if (!ref) {
    const lines: string[] = await ctx.runQuery(internal.coach.reads.snapshot, {
      userId: turn.userId,
    });
    return await staticTurn(
      ctx,
      turn.turnId,
      deterministicSnapshotReply(lines),
    );
  }
  const sources = catalogSources(ctx);
  let toolPin: string[] | null | undefined;
  try {
    toolPin = await toolsRoutingWith(ref, sources);
  } catch {
    toolPin = undefined;
  }
  if (toolPin === null) {
    await ctx.runMutation(internal.coach.turns.logEvent, {
      userId: turn.userId,
      kind: "tools_unavailable",
      provider: ref.provider,
      model: ref.model,
    });
    return await staticTurn(ctx, turn.turnId, NO_TOOLS_REPLY);
  }
  const distinctId = turn.analyticsConsent ? turn.userId : undefined;
  const loadContext: Promise<TurnContext> = ctx.runQuery(
    internal.coach.reads.turnContext,
    { userId: turn.userId },
  );
  const [allowWrite, context, replyLanguage] = await Promise.all([
    canWriteMealsWith(ref, sources),
    loadContext,
    turn.question
      ? detectReplyLanguage(
          ref,
          turn.question,
          turn.earlier,
          aiCallTelemetry(distinctId, "coach-reply-language"),
        )
      : Promise.resolve(turn.chatLanguage?.trim() || null),
  ]);
  const flush = async () => {
    await flushAiTelemetry();
  };
  return {
    model: resolveModel(toolPin ? { ...ref, routeOnly: toolPin } : ref),
    tools: coachTools({
      userId: turn.userId,
      runId: turn.runId,
      today: context.today,
      allowWrite,
    }),
    instructions: coachInstructions({
      ...context,
      allowWrite,
      replyLanguage,
    }),
    providerOptions: reasoningOptions(ref),
    reasoning: gatewayReasoning(ref),
    maxOutputTokens: coachMaxOutputTokens(ref),
    ...aiCallTelemetry(distinctId, "coach-turn"),
    onEnd: flush,
    onError: flush,
    onAbort: flush,
  };
};

export const respond = coachAgent.generateAction({
  prepareCall: prepareCoachCall,
});

export const askSummary = internalSystemAction({
  args: { turnId: v.id("coachTurns"), userId: v.id("users") },
  handler: async (ctx, { turnId, userId }) => {
    const ref = await loadModelRef(ctx, userId);
    const context: TurnContext = await ctx.runQuery(
      internal.coach.reads.turnContext,
      {
        userId,
      },
    );
    const question = ref
      ? await summaryQuestion(
          ref,
          context.chatLanguage,
          aiCallTelemetry(undefined, "coach-summary-question"),
        )
      : SUMMARY_FALLBACK_ASK;
    if (ref) await flushAiTelemetry();
    await ctx.runMutation(internal.coach.turns.startSummary, {
      turnId,
      question,
    });
  },
});
