import { ConvexError } from "convex/values";
import type { CoachWriteTool } from "@/lib/ai/coachToolSpecs";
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
import { latestMeasurement } from "./body";
import { closeDayOutputOf } from "./coachReads";
import { findDay } from "./days";
import { listMemoryFiles } from "./memory";
import type { UserMutationCtx } from "./writeContext";

export interface CoachWriteCall {
  today: string;
  input: unknown;
  key: () => Promise<string | undefined>;
}

type CoachWrite = (
  ctx: UserMutationCtx,
  call: CoachWriteCall,
) => Promise<unknown>;

type ToolInput = Record<string, unknown>;

export async function guarded<T>(write: () => Promise<T>): Promise<T | object> {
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

export const COACH_WRITES: Record<CoachWriteTool, CoachWrite> = {
  log_meal: async (ctx, { today, input, key }) =>
    logFromCatalogWrite.handler(ctx, {
      day: today,
      input,
      idempotencyKey: await key(),
    }),
  log_estimated_meal: async (ctx, { today, input, key }) =>
    logEstimatedWrite.handler(ctx, {
      day: today,
      input,
      idempotencyKey: await key(),
    }),
  update_meal: async (ctx, { input, key }) =>
    correctWrite.handler(ctx, { input, idempotencyKey: await key() }),
  delete_meal: async (ctx, { input, key }) =>
    removeLoggedWrite.handler(ctx, { input, idempotencyKey: await key() }),
  update_rule: async (ctx, { input, key }) => {
    const { key: rawKey, value } = input as { key: string; value: string };
    const ruleName = ruleKey(rawKey);
    if (!ruleName) return { logged: false, error: "The rule key was empty." };
    await saveRuleWrite.handler(ctx, {
      key: ruleName,
      value,
      idempotencyKey: await key(),
    });
    return { logged: true, rule: { key: ruleName, value } };
  },
  set_current_location: async (ctx, { input, key }) => {
    const { city } = input as { city: string | null };
    const slug = locationSlug(city);
    if (city && !slug) {
      return { logged: false, error: "city needs letters or digits." };
    }
    const cities = memoryCities(await listMemoryFiles(ctx, ctx.user._id));
    const location = slug ? canonicalCity(slug, cities) : null;
    await setCurrentLocationWrite.handler(ctx, {
      location,
      idempotencyKey: await key(),
    });
    return { saved: true, current_location: location, known_cities: cities };
  },
  log_fatigue: async (ctx, { today, input, key }) => {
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
      idempotencyKey: await key(),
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
  },
  log_workout_session: async (ctx, { today, input, key }) => {
    const saved = await logSessionWrite.handler(ctx, {
      day: today,
      session: input as Parameters<
        typeof logSessionWrite.handler
      >[1]["session"],
      idempotencyKey: await key(),
    });
    return {
      logged: true,
      ...(await closedDayNote(ctx, today)),
      session: { label: saved.label, exercises: saved.exercises },
    };
  },
  log_measurement: async (ctx, { today, input, key }) => {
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
      idempotencyKey: await key(),
    });
    return {
      logged: true,
      ...(await closedDayNote(ctx, today)),
      measurement: { type: measurement.type, value },
    };
  },
  close_day: async (ctx, { today, input, key }) => {
    const { steps, notes } = input as { steps: number; notes?: string | null };
    await closeWrite.handler(ctx, {
      day: today,
      steps,
      notes: notes || null,
      idempotencyKey: await key(),
    });
    return await closeDayOutputOf(ctx, ctx.user._id, today);
  },
  set_targets: async (ctx, { input, key }) => {
    const targets = input as Targets;
    await updateTargetsWrite.handler(ctx, {
      targets,
      idempotencyKey: await key(),
    });
    return { logged: true, targets };
  },
};

export async function runMemoryCommand(
  ctx: UserMutationCtx,
  { input, key }: Omit<CoachWriteCall, "today">,
  allowWrite: boolean,
): Promise<unknown> {
  const command = input as MemoryCommandInput;
  if (!allowWrite && command.command !== "view") {
    return {
      error: "Error: memory is read-only with this model; only view works.",
    };
  }
  return await runWrite.handler(ctx, {
    ...(command as ToolInput),
    command: command.command,
    ...(command.command === "view" ? {} : { idempotencyKey: await key() }),
  } as Parameters<typeof runWrite.handler>[1]);
}
