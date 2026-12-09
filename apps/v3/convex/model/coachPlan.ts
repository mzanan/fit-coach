import {
  deterministicSnapshotReply,
  NO_TOOLS_REPLY,
} from "@/lib/ai/coachReplyText";
import { detectReplyLanguage } from "@/lib/ai/coachSideCalls";
import { TURN_LIMIT_TEXT } from "@/lib/ai/limits";
import { canWriteMealsWith, toolsRoutingWith } from "@/lib/ai/modelCatalog";
import type { ModelRef } from "@/lib/ai/models";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import type { TurnContext } from "../coach/reads";
import type { PromptTurn } from "../coach/turns";
import { aiCallTelemetry } from "./aiTelemetry";
import { catalogSources } from "./catalogSources";
import { loadModelRef } from "./modelRef";

export interface ModelPlan {
  kind: "model";
  ref: ModelRef;
  toolPin: string[] | undefined;
  allowWrite: boolean;
  context: TurnContext;
  replyLanguage: string | null;
  distinctId: Id<"users"> | undefined;
}

export type CoachPlan = { kind: "static"; text: string } | ModelPlan;

async function staticPlan(
  ctx: ActionCtx,
  turnId: Id<"coachTurns">,
  text: string,
): Promise<CoachPlan> {
  await ctx.runMutation(internal.coach.turns.markRuleBased, { turnId });
  return { kind: "static", text };
}

export async function planCoachTurn(
  ctx: ActionCtx,
  turn: PromptTurn,
): Promise<CoachPlan> {
  if (turn.limited) return await staticPlan(ctx, turn.turnId, TURN_LIMIT_TEXT);
  const ref = await loadModelRef(ctx, turn.userId);
  if (!ref) {
    const lines: string[] = await ctx.runQuery(internal.coach.reads.snapshot, {
      userId: turn.userId,
    });
    return await staticPlan(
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
    return await staticPlan(ctx, turn.turnId, NO_TOOLS_REPLY);
  }
  const distinctId = turn.analyticsConsent ? turn.userId : undefined;
  const [allowWrite, context, replyLanguage] = await Promise.all([
    canWriteMealsWith(ref, sources),
    ctx.runQuery(internal.coach.reads.turnContext, { userId: turn.userId }),
    turn.question
      ? detectReplyLanguage(
          ref,
          turn.question,
          turn.earlier,
          aiCallTelemetry(distinctId, "coach-reply-language"),
        )
      : Promise.resolve(turn.chatLanguage?.trim() || null),
  ]);
  return {
    kind: "model",
    ref,
    toolPin,
    allowWrite,
    context,
    replyLanguage,
    distinctId,
  };
}
