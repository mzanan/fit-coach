import { ConvexError, v } from "convex/values";
import type { MemoryCommandInput } from "@/lib/history/memorySchemas";
import { memoryCities } from "@/lib/memory/memoryIndex";
import { TOOL_FAILURE } from "@/lib/ai/toolOutputCap";
import type { Targets } from "@/lib/targets";
import { canonicalCity, locationSlug, ruleKey } from "@/lib/userMemory";
import {
  CLOSED_DAY_NOTE,
  measurementJump,
  measurementJumpCheck,
} from "@/lib/writeChecks";
import { logWrite } from "../bodyMeasurements";
import { closeWrite } from "../days";
import { saveWrite as saveFatigueWrite } from "../fatigueLogs";
import { coachMutation } from "../functions";
import {
  correctWrite,
  logEstimatedWrite,
  logFromCatalogWrite,
  removeLoggedWrite,
} from "../meals";
import { runWrite } from "../memory";
import { setCurrentLocationWrite, updateTargetsWrite } from "../profile";
import { saveWrite as saveRuleWrite } from "../rules";
import { logSessionWrite } from "../workouts";
import { latestMeasurement } from "../model/body";
import { closeDayOutputOf } from "../model/coachReads";
import { findDay } from "../model/days";
import { listMemoryFiles } from "../model/memory";
import { receiptsWithKeyPrefix } from "../model/receipts";
import type { UserMutationCtx } from "../model/writeContext";

const turnArgs = { runId: v.string(), today: v.string(), input: v.any() };

type ToolInput = Record<string, unknown>;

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

async function guarded<T>(write: () => Promise<T>): Promise<T | object> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof ConvexError) {
      return {
        logged: false,
        error: typeof error.data === "string" ? error.data : error.message,
      };
    }
    console.error("coach write failed", error);
    return TOOL_FAILURE;
  }
}

async function closedDayNote(
  ctx: UserMutationCtx,
  day: string,
): Promise<{ note?: string }> {
  const row = await findDay(ctx.db, ctx.user._id, day);
  return row?.closedAt ? { note: CLOSED_DAY_NOTE } : {};
}

export const logMeal = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, today, input }) =>
    guarded(async () =>
      logFromCatalogWrite.handler(ctx, {
        day: today,
        input,
        idempotencyKey: await nextRunKey(ctx, runId),
      }),
    ),
});

export const logEstimatedMeal = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, today, input }) =>
    guarded(async () =>
      logEstimatedWrite.handler(ctx, {
        day: today,
        input,
        idempotencyKey: await nextRunKey(ctx, runId),
      }),
    ),
});

export const updateMeal = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, input }) =>
    guarded(async () =>
      correctWrite.handler(ctx, {
        input,
        idempotencyKey: await nextRunKey(ctx, runId),
      }),
    ),
});

export const deleteMeal = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, input }) =>
    guarded(async () =>
      removeLoggedWrite.handler(ctx, {
        input,
        idempotencyKey: await nextRunKey(ctx, runId),
      }),
    ),
});

export const updateRule = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, input }) =>
    guarded(async () => {
      const { key: rawKey, value } = input as { key: string; value: string };
      const key = ruleKey(rawKey);
      if (!key) return { logged: false, error: "The rule key was empty." };
      await saveRuleWrite.handler(ctx, {
        key,
        value,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return { logged: true, rule: { key, value } };
    }),
});

export const setCurrentLocation = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, input }) =>
    guarded(async () => {
      const { city } = input as { city: string | null };
      const slug = locationSlug(city);
      if (city && !slug) {
        return { logged: false, error: "city needs letters or digits." };
      }
      const cities = memoryCities(await listMemoryFiles(ctx, ctx.user._id));
      const location = slug ? canonicalCity(slug, cities) : null;
      await setCurrentLocationWrite.handler(ctx, {
        location,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return { saved: true, current_location: location, known_cities: cities };
    }),
});

export const logFatigue = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, today, input }) =>
    guarded(async () => {
      const fatigue = input as {
        time_of_day: string;
        score: number | null;
        sleep_hours: number | null;
        sleep_location: string | null;
      };
      await saveFatigueWrite.handler(ctx, {
        timeOfDay: fatigue.time_of_day,
        score: fatigue.score,
        sleepHours: fatigue.sleep_hours,
        sleepLocation: fatigue.sleep_location,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return {
        logged: true,
        ...(await closedDayNote(ctx, today)),
        fatigue: {
          time_of_day: fatigue.time_of_day,
          score: fatigue.score,
          sleep_hours: fatigue.sleep_hours,
          sleep_location: fatigue.sleep_location,
        },
      };
    }),
});

export const logWorkoutSession = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, today, input }) =>
    guarded(async () => {
      const saved = await logSessionWrite.handler(ctx, {
        day: today,
        session: input,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return {
        logged: true,
        ...(await closedDayNote(ctx, today)),
        session: { label: saved.label, exercises: saved.exercises },
      };
    }),
});

export const logMeasurement = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, today, input }) =>
    guarded(async () => {
      const measurement = input as {
        type: string;
        value: number | null;
        confirmed?: boolean;
      };
      const value = measurement.type === "photo" ? null : measurement.value;
      if (!measurement.confirmed && value !== null) {
        const previous = await latestMeasurement(
          ctx,
          ctx.user._id,
          measurement.type,
        );
        if (
          previous?.value != null &&
          measurementJump(measurement.type, previous.value, value)
        ) {
          return measurementJumpCheck(measurement.type, previous.value, value);
        }
      }
      await logWrite.handler(ctx, {
        type: measurement.type,
        value,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return {
        logged: true,
        ...(await closedDayNote(ctx, today)),
        measurement: { type: measurement.type, value },
      };
    }),
});

export const closeDay = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, today, input }) =>
    guarded(async () => {
      const { steps, notes } = input as {
        steps: number;
        notes?: string | null;
      };
      await closeWrite.handler(ctx, {
        day: today,
        steps,
        notes: notes || null,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return await closeDayOutputOf(ctx, ctx.user._id, today);
    }),
});

export const setTargets = coachMutation({
  args: turnArgs,
  handler: async (ctx, { runId, input }) =>
    guarded(async () => {
      const targets = input as Targets;
      await updateTargetsWrite.handler(ctx, {
        targets,
        idempotencyKey: await nextRunKey(ctx, runId),
      });
      return { logged: true, targets };
    }),
});

export const memory = coachMutation({
  args: { ...turnArgs, allowWrite: v.boolean() },
  handler: async (ctx, { runId, input, allowWrite }) =>
    guarded(async () => {
      const command = input as MemoryCommandInput;
      if (!allowWrite && command.command !== "view") {
        return {
          error: "Error: memory is read-only with this model; only view works.",
        };
      }
      return await runWrite.handler(ctx, {
        ...(command as ToolInput),
        command: command.command,
        ...(command.command === "view"
          ? {}
          : { idempotencyKey: await nextRunKey(ctx, runId) }),
      } as Parameters<typeof runWrite.handler>[1]);
    }),
});
