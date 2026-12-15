import { planInstructions } from "@/lib/ai/coachInstructions";
import { coachModelCall } from "@/lib/ai/coachModelCall";
import { staticReplyModel } from "@/lib/ai/staticReplyModel";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { aiCallTelemetry, flushAiTelemetry } from "../model/aiTelemetry";
import { coachAgent } from "../model/coachAgent";
import { planCoachTurn } from "../model/coachPlan";
import { coachTools } from "../model/coachTools";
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
  const flush = async () => {
    await flushAiTelemetry();
  };
  return {
    ...coachModelCall(plan.ref, plan.toolPin),
    tools: coachTools({
      userId: turn.userId,
      runId: turn.runId,
      today: plan.context.today,
      allowWrite: plan.allowWrite,
    }),
    instructions: planInstructions(plan),
    ...aiCallTelemetry(plan.distinctId, "coach-turn"),
    onEnd: flush,
    onError: flush,
    onAbort: flush,
  };
};

export const respond = coachAgent.generateAction({
  prepareCall: prepareCoachCall,
});
