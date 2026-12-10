import { v } from "convex/values";
import type { CoachWriteTool } from "@/lib/ai/coachToolSpecs";
import { coachMutation } from "../functions";
import { COACH_WRITES, guarded, runMemoryCommand } from "../model/coachWrites";
import { receiptsWithKeyPrefix } from "../model/receipts";
import type { UserMutationCtx } from "../model/writeContext";

const turnArgs = { runId: v.string(), today: v.string(), input: v.any() };

export function runKeyPrefix(runId: string): string {
  return `coach:${runId}:`;
}

async function nextRunKey(
  ctx: UserMutationCtx,
  runId: string,
): Promise<string> {
  const prefix = runKeyPrefix(runId);
  const used = await receiptsWithKeyPrefix(ctx, ctx.user._id, prefix);
  return `${prefix}${used.length + 1}`;
}

function coachWrite(tool: CoachWriteTool) {
  return coachMutation({
    args: turnArgs,
    handler: async (ctx, { runId, today, input }) =>
      guarded(async () =>
        COACH_WRITES[tool](ctx, {
          today,
          input,
          key: () => nextRunKey(ctx, runId),
        }),
      ),
  });
}

export const logMeal = coachWrite("log_meal");

export const logEstimatedMeal = coachWrite("log_estimated_meal");

export const updateMeal = coachWrite("update_meal");

export const deleteMeal = coachWrite("delete_meal");

export const updateRule = coachWrite("update_rule");

export const setCurrentLocation = coachWrite("set_current_location");

export const logFatigue = coachWrite("log_fatigue");

export const logWorkoutSession = coachWrite("log_workout_session");

export const logMeasurement = coachWrite("log_measurement");

export const closeDay = coachWrite("close_day");

export const setTargets = coachWrite("set_targets");

export const memory = coachMutation({
  args: { ...turnArgs, allowWrite: v.boolean() },
  handler: async (ctx, { runId, input, allowWrite }) =>
    guarded(async () =>
      runMemoryCommand(
        ctx,
        { input, key: () => nextRunKey(ctx, runId) },
        allowWrite,
      ),
    ),
});
