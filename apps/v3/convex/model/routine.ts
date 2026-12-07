import { z } from "zod";
import { logicalDayOf, type DayConfig } from "@/lib/dates";
import { nextWeight, todaysLabel } from "@/lib/routine";
import { normalizeSearch } from "@/lib/search";
import {
  formatSetLine,
  PROGRESSION_SESSIONS_REQUIRED,
} from "@/lib/workoutHistory";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { liveOnly } from "./tombstones";
import {
  exerciseSessions,
  getLiveWorkout,
  type ExerciseSessionSets,
} from "./workouts";
import type { UserMutationCtx } from "./writeContext";

export type RoutineSlotDoc = Doc<"routineSlots">;
export type RoutineExerciseDoc = Doc<"routineExercises">;

export interface RoutineExerciseView {
  id: Id<"routineExercises">;
  name: string;
  target_sets: number;
  target_reps: number;
  reps_max: number | null;
  target_seconds: number | null;
  rest_seconds: number | null;
  target_rir: number | null;
  notes: string | null;
  current_weight: number | null;
  per_side: boolean;
  prescribed_weight: number | null;
  raise: boolean;
  reason: string;
  last: string;
}

export interface TodaysRoutine {
  label: string | null;
  exercises: RoutineExerciseView[];
}

export const slotInput = z.object({
  weekday: z.number().int().min(0).max(6),
  label: z.string().trim().min(1).max(60),
});

export const routineExerciseInput = z.object({
  label: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  sort: z.number().int().min(0).optional(),
  targetSets: z.number().int().min(1).max(20).optional(),
  targetReps: z.number().int().min(1).max(100).optional(),
  currentWeight: z.number().min(0).max(2000).optional().nullable(),
  perSide: z.boolean().optional(),
  incrementKg: z.number().min(0.25).max(100).optional(),
});

export async function listSlots(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<RoutineSlotDoc[]> {
  return liveOnly(
    await ctx.db
      .query("routineSlots")
      .withIndex("by_user_weekday", (q) => q.eq("userId", userId))
      .collect(),
  );
}

export async function listRoutineExercises(
  ctx: QueryCtx,
  userId: Id<"users">,
  label: string,
): Promise<RoutineExerciseDoc[]> {
  const rows = await ctx.db
    .query("routineExercises")
    .withIndex("by_user_label", (q) =>
      q.eq("userId", userId).eq("label", label),
    )
    .collect();
  return liveOnly(rows)
    .filter((row) => row.active)
    .sort((a, b) => a.sort - b.sort);
}

async function priorSessions(
  ctx: QueryCtx,
  userId: Id<"users">,
  exerciseName: string,
  day: string,
  limit: number,
): Promise<ExerciseSessionSets[]> {
  const sessions = await exerciseSessions(ctx, userId, exerciseName, limit + 1);
  return sessions.filter((session) => session.day !== day).slice(0, limit);
}

function weightInput(exercise: RoutineExerciseDoc) {
  return {
    current_weight: exercise.currentWeight ?? null,
    increment_kg: exercise.incrementKg,
  };
}

export async function todaysRoutine(
  ctx: QueryCtx,
  userId: Id<"users">,
  day: string,
): Promise<TodaysRoutine> {
  const label = todaysLabel(await listSlots(ctx, userId), day);
  if (!label) return { label: null, exercises: [] };
  const exercises = await listRoutineExercises(ctx, userId, label);
  const views = await Promise.all(
    exercises.map(async (exercise) => {
      const sessions = await priorSessions(
        ctx,
        userId,
        exercise.name,
        day,
        PROGRESSION_SESSIONS_REQUIRED,
      );
      const result = nextWeight(weightInput(exercise), sessions);
      return {
        id: exercise._id,
        name: exercise.name,
        target_sets: exercise.targetSets,
        target_reps: exercise.targetReps,
        reps_max: exercise.repsMax ?? null,
        target_seconds: exercise.targetSeconds ?? null,
        rest_seconds: exercise.restSeconds ?? null,
        target_rir: exercise.targetRir ?? null,
        notes: exercise.notes ?? null,
        current_weight: exercise.currentWeight ?? null,
        per_side: exercise.perSide,
        prescribed_weight: result.weight,
        raise: result.raise,
        reason: result.reason,
        last: formatSetLine(sessions[0]?.sets ?? []),
      };
    }),
  );
  return { label, exercises: views };
}

export async function applyProgression(
  ctx: UserMutationCtx,
  day: string,
  label: string,
  cfg: DayConfig,
): Promise<number> {
  const userId = ctx.user._id;
  const [exercises, workout] = await Promise.all([
    listRoutineExercises(ctx, userId, label),
    getLiveWorkout(ctx, userId, day),
  ]);
  if (!workout) return 0;

  const loggedByName = new Map<string, (number | undefined)[]>();
  for (const exercise of workout.exercises) {
    const key = normalizeSearch(exercise.name);
    const weights = loggedByName.get(key) ?? [];
    weights.push(...exercise.sets.map((set) => set.weight));
    loggedByName.set(key, weights);
  }

  let raised = 0;
  for (const exercise of exercises) {
    if (logicalDayOf(new Date(exercise.updatedAt), cfg) === day) continue;
    const logged = loggedByName.get(normalizeSearch(exercise.name));
    if (!logged || logged.length === 0) continue;
    const sessions = await priorSessions(
      ctx,
      userId,
      exercise.name,
      day,
      PROGRESSION_SESSIONS_REQUIRED,
    );
    const result = nextWeight(weightInput(exercise), sessions);
    if (!result.raise || result.weight == null) continue;
    if (!logged.some((weight) => weight === result.weight)) continue;
    await ctx.db.patch("routineExercises", exercise._id, {
      currentWeight: result.weight,
      updatedAt: Date.now(),
    });
    raised += 1;
  }
  return raised;
}
