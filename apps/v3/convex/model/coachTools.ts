import { createTool } from "@convex-dev/agent";
import { writeDayAccepted } from "@/lib/writeDay";
import type { FunctionReference } from "convex/server";
import type { ToolSet } from "ai";
import {
  COACH_READ_TOOLS,
  coachToolSpecs,
  type CoachToolName,
  type CoachWriteTool,
  needsCardApproval,
} from "@/lib/ai/coachToolSpecs";
import { withToolRules } from "@/lib/ai/toolRules";
import {
  capToolOutput,
  memoryOutputText,
  TOOL_FAILURE,
} from "@/lib/ai/toolOutputCap";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

export interface CoachTurnTarget {
  userId: Id<"users">;
  runId: string;
  today: string;
  allowWrite: boolean;
}

type WriteArgs = {
  userId: Id<"users">;
  runId: string;
  today: string;
  input: unknown;
};

export type WriteMutation = FunctionReference<
  "mutation",
  "internal",
  WriteArgs
>;

export const WRITE_MUTATIONS: Record<CoachWriteTool, WriteMutation> = {
  log_meal: internal.coach.writes.logMeal,
  log_estimated_meal: internal.coach.writes.logEstimatedMeal,
  update_meal: internal.coach.writes.updateMeal,
  delete_meal: internal.coach.writes.deleteMeal,
  update_rule: internal.coach.writes.updateRule,
  set_current_location: internal.coach.writes.setCurrentLocation,
  log_fatigue: internal.coach.writes.logFatigue,
  log_workout_session: internal.coach.writes.logWorkoutSession,
  log_measurement: internal.coach.writes.logMeasurement,
  close_day: internal.coach.writes.closeDay,
  set_targets: internal.coach.writes.setTargets,
};

function readTool(
  name: CoachToolName,
  spec: ReturnType<typeof coachToolSpecs>[CoachToolName],
  target: CoachTurnTarget,
) {
  return createTool({
    description: spec.description,
    inputSchema: spec.inputSchema,
    execute: async (ctx, input: unknown) => {
      try {
        return capToolOutput(
          await ctx.runQuery(internal.coach.reads.run, {
            userId: target.userId,
            today: target.today,
            tool: name,
            input: input ?? {},
          }),
        );
      } catch (error) {
        console.error(`coach tool ${name} failed`, error);
        return TOOL_FAILURE;
      }
    },
  });
}

function memoryTool(
  spec: ReturnType<typeof coachToolSpecs>[CoachToolName],
  target: CoachTurnTarget,
) {
  return createTool({
    description: spec.description,
    inputSchema: spec.inputSchema,
    mutation: internal.coach.writes.memory,
    mutationArgs: (input: unknown) => ({
      userId: target.userId,
      runId: target.runId,
      today: target.today,
      allowWrite: target.allowWrite,
      input,
    }),
    toModelOutput: (_ctx, { output }) => ({
      type: "text",
      value: memoryOutputText(output),
    }),
  });
}

function writeTool(
  name: CoachWriteTool,
  spec: ReturnType<typeof coachToolSpecs>[CoachToolName],
  target: CoachTurnTarget,
) {
  return createTool({
    description: spec.description,
    inputSchema: spec.inputSchema,
    mutation: WRITE_MUTATIONS[name],
    mutationArgs: (input: unknown) => ({
      userId: target.userId,
      runId: target.runId,
      today: target.today,
      input,
    }),
    needsApproval: needsCardApproval(name)
      ? (_ctx: unknown, input: unknown) => writeDayAccepted(input, target.today)
      : false,
  });
}

export function coachTools(target: CoachTurnTarget): ToolSet {
  const specs = coachToolSpecs(target.allowWrite);
  const tools: ToolSet = {};
  for (const name of COACH_READ_TOOLS) {
    tools[name] =
      name === "memory"
        ? memoryTool(specs[name], target)
        : readTool(name, specs[name], target);
  }
  if (target.allowWrite) {
    for (const name of Object.keys(WRITE_MUTATIONS) as CoachWriteTool[]) {
      tools[name] = writeTool(name, specs[name], target);
    }
  }
  return withToolRules(tools);
}
