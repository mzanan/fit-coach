import { v } from "convex/values";
import { coachInstructions } from "@/lib/ai/coachInstructions";
import { SUMMARY_FALLBACK_ASK, summaryQuestion } from "@/lib/ai/coachSideCalls";
import {
  coachMaxOutputTokens,
  gatewayReasoning,
  reasoningOptions,
  resolveModel,
} from "@/lib/ai/models";
import { staticReplyModel } from "@/lib/ai/staticReplyModel";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { internalSystemAction } from "../functions";
import { aiCallTelemetry, flushAiTelemetry } from "../model/aiTelemetry";
import { coachAgent } from "../model/coachAgent";
import { planCoachTurn } from "../model/coachPlan";
import { coachTools } from "../model/coachTools";
import { loadModelRef } from "../model/modelRef";
import type { TurnContext } from "./reads";
import type { PromptTurn } from "./turns";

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
  const plan = await planCoachTurn(ctx, turn);
  if (plan.kind === "static") {
    return { model: staticReplyModel(plan.text), tools: {} };
  }
  const { ref, toolPin, allowWrite, context, replyLanguage, distinctId } = plan;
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
