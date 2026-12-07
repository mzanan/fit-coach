import { ConvexError, v } from "convex/values";
import {
  dayString,
  workoutSessionInput,
  workoutSetInput,
} from "@/lib/validation";
import { userMutation, userQuery, userWrite } from "./functions";
import { parseInput } from "./model/validate";
import { exerciseResolver } from "./model/exerciseCatalog";
import { requireLiveOwned } from "./model/ownership";
import { dayConfigOf, getProfile } from "./model/profiles";
import { writeOnce } from "./model/receipts";
import { applyProgression } from "./model/routine";
import { softDelete } from "./model/tombstones";
import {
  exerciseSessions as loadExerciseSessions,
  findExercise,
  getLiveWorkout,
  getOrCreateWorkout,
  hydrateWorkout,
  insertWorkoutSession,
  nextExerciseSort,
  nextSetIndex,
  recentLiveWorkouts,
  replaceExercise,
  resolveWorkoutSession,
  workoutHistory,
} from "./model/workouts";
import type { UserMutationCtx } from "./model/writeContext";
import type { Id } from "./_generated/dataModel";
import { newKey } from "./model/embeddedKeys";

const nullableNumber = v.union(v.number(), v.null());

const sessionArg = v.object({
  session_type: v.string(),
  notes: v.optional(v.string()),
  exercises: v.array(
    v.object({
      name: v.string(),
      exercise_catalog_id: v.optional(v.union(v.string(), v.null())),
      notes: v.optional(v.string()),
      sets: v.array(
        v.object({
          reps: nullableNumber,
          weight: nullableNumber,
          per_side: v.optional(v.boolean()),
          is_pr: v.optional(v.boolean()),
        }),
      ),
    }),
  ),
});

const setRef = {
  workoutId: v.id("workouts"),
  exerciseKey: v.string(),
  setKey: v.string(),
};

function parseDay(day: string): string {
  return parseInput(dayString, day, "day");
}

function parseSession(session: unknown) {
  const { notes } = session as { notes?: string };
  return {
    ...parseInput(workoutSessionInput, session, "workout session"),
    notes,
  };
}

async function progressAfterWrite(
  ctx: UserMutationCtx,
  workoutId: Id<"workouts">,
) {
  const workout = await ctx.db.get("workouts", workoutId);
  if (!workout?.label) return;
  const profile = await getProfile(ctx, ctx.user._id);
  await applyProgression(
    ctx,
    workout.logicalDay,
    workout.label,
    dayConfigOf(profile),
  );
}

export const forDay = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => {
    const workout = await getLiveWorkout(ctx, ctx.user._id, parseDay(day));
    return workout ? await hydrateWorkout(ctx, workout) : null;
  },
});

export const recent = userQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit = 10 }) =>
    recentLiveWorkouts(
      ctx,
      ctx.user._id,
      Math.min(Math.max(Math.trunc(limit), 1), 60),
    ),
});

export const history = userQuery({
  args: { beforeDay: v.string() },
  handler: async (ctx, { beforeDay }) =>
    workoutHistory(ctx, ctx.user._id, parseDay(beforeDay)),
});

export const exerciseSessions = userQuery({
  args: { exerciseName: v.string(), limit: v.number() },
  handler: async (ctx, { exerciseName, limit }) =>
    loadExerciseSessions(
      ctx,
      ctx.user._id,
      exerciseName,
      Math.min(Math.max(Math.trunc(limit), 1), 60),
    ),
});

export const previewSession = userQuery({
  args: { session: sessionArg },
  handler: async (ctx, { session }) =>
    resolveWorkoutSession(exerciseResolver(ctx), parseSession(session)),
});

export const ensure = userMutation({
  args: { day: v.string(), label: v.optional(v.string()) },
  handler: async (ctx, { day, label }) =>
    (await getOrCreateWorkout(ctx, parseDay(day), label)).id,
});

export const addExercise = userMutation({
  args: {
    workoutId: v.id("workouts"),
    name: v.string(),
    exerciseCatalogId: v.optional(v.string()),
  },
  handler: async (ctx, { workoutId, name, exerciseCatalogId }) => {
    if (name.trim() === "") throw new ConvexError("Exercise name is required");
    const workout = await requireLiveOwned(ctx, workoutId, ctx.user._id);
    const resolved = await exerciseResolver(ctx)(name, exerciseCatalogId);
    await ctx.db.patch("workouts", workoutId, {
      exercises: [
        ...workout.exercises,
        {
          key: newKey(workout.exercises.map((exercise) => exercise.key)),
          name: resolved.name,
          sort: nextExerciseSort(workout),
          exerciseCatalogId: resolved.catalogId ?? undefined,
          sets: [],
        },
      ],
    });
  },
});

export const addSet = userMutation({
  args: {
    workoutId: v.id("workouts"),
    exerciseKey: v.string(),
    reps: nullableNumber,
    weight: nullableNumber,
    perSide: v.boolean(),
  },
  handler: async (ctx, { workoutId, exerciseKey, reps, weight, perSide }) => {
    const set = parseInput(
      workoutSetInput,
      { reps, weight, per_side: perSide },
      "set",
    );
    const workout = await requireLiveOwned(ctx, workoutId, ctx.user._id);
    const exercise = findExercise(workout, exerciseKey);
    await ctx.db.patch("workouts", workoutId, {
      exercises: replaceExercise(workout, exerciseKey, (current) => ({
        ...current,
        sets: [
          ...current.sets,
          {
            key: newKey(exercise.sets.map((existing) => existing.key)),
            setIndex: nextSetIndex(exercise),
            reps: set.reps ?? undefined,
            weight: set.weight ?? undefined,
            perSide: set.per_side,
            isPr: false,
          },
        ],
      })),
    });
    await progressAfterWrite(ctx, workoutId);
  },
});

export const toggleSetPr = userMutation({
  args: setRef,
  handler: async (ctx, { workoutId, exerciseKey, setKey }) => {
    const workout = await requireLiveOwned(ctx, workoutId, ctx.user._id);
    const exercise = findExercise(workout, exerciseKey);
    if (!exercise.sets.some((set) => set.key === setKey)) {
      throw new ConvexError("Not found");
    }
    await ctx.db.patch("workouts", workoutId, {
      exercises: replaceExercise(workout, exerciseKey, (current) => ({
        ...current,
        sets: current.sets.map((set) =>
          set.key === setKey ? { ...set, isPr: !set.isPr } : set,
        ),
      })),
    });
  },
});

export const deleteSet = userMutation({
  args: setRef,
  handler: async (ctx, { workoutId, exerciseKey, setKey }) => {
    const workout = await requireLiveOwned(ctx, workoutId, ctx.user._id);
    findExercise(workout, exerciseKey);
    await ctx.db.patch("workouts", workoutId, {
      exercises: replaceExercise(workout, exerciseKey, (current) => ({
        ...current,
        sets: current.sets.filter((set) => set.key !== setKey),
      })),
    });
  },
});

export const deleteExercise = userMutation({
  args: { workoutId: v.id("workouts"), exerciseKey: v.string() },
  handler: async (ctx, { workoutId, exerciseKey }) => {
    const workout = await requireLiveOwned(ctx, workoutId, ctx.user._id);
    await ctx.db.patch("workouts", workoutId, {
      exercises: replaceExercise(workout, exerciseKey, () => null),
    });
  },
});

export const remove = userMutation({
  args: { workoutId: v.id("workouts") },
  handler: async (ctx, { workoutId }) => {
    await requireLiveOwned(ctx, workoutId, ctx.user._id);
    await softDelete(ctx, "workouts", workoutId);
  },
});

export const logSessionWrite = userWrite({
  args: {
    day: v.string(),
    session: sessionArg,
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, { day, session, idempotencyKey }) =>
    writeOnce(
      ctx,
      { idempotencyKey, tool: "log_workout_session", input: { day, session } },
      async () => {
        const logicalDay = parseDay(day);
        const resolved = await resolveWorkoutSession(
          exerciseResolver(ctx),
          parseSession(session),
        );
        const workoutId = await insertWorkoutSession(ctx, logicalDay, resolved);
        await progressAfterWrite(ctx, workoutId);
        return {
          workoutId,
          label: resolved.label,
          exercises: resolved.exercises.map((exercise) => ({
            name: exercise.name,
            sets: exercise.sets,
          })),
        };
      },
    ),
});

export const logSession = userMutation(logSessionWrite);
