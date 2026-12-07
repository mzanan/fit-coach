import { ConvexError } from "convex/values";
import type { z } from "zod";
import { formatExerciseMeta } from "@/lib/exercises";
import { normalizeSearch } from "@/lib/search";
import { workoutSessionInput } from "@/lib/validation";
import { topSet, type HistorySet } from "@/lib/workoutHistory";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { ExerciseResolver } from "./exerciseCatalog";
import { firstLive, isLive } from "./tombstones";
import type { UserMutationCtx } from "./writeContext";
import { withKeys } from "./embeddedKeys";

export const WORKOUT_LOOKBACK = 60;
export const WORKOUT_HISTORY_NAMES = 24;

export type WorkoutDoc = Doc<"workouts">;
export type WorkoutExercise = WorkoutDoc["exercises"][number];
export type WorkoutSet = WorkoutExercise["sets"][number];

export interface ExerciseView extends WorkoutExercise {
  gifPath: string | null;
  meta: string | null;
}

export interface WorkoutView extends Omit<WorkoutDoc, "exercises"> {
  exercises: ExerciseView[];
}

export interface LastPerformance {
  day: string;
  displayName: string;
  sets: HistorySet[];
  top: HistorySet | null;
}

export interface WorkoutHistory {
  lastByName: Record<string, LastPerformance>;
  names: string[];
  lastLabel: string | null;
}

export interface ExerciseSessionSets {
  day: string;
  sets: HistorySet[];
}

export type WorkoutSessionInput = z.infer<typeof workoutSessionInput> & {
  notes?: string;
};

export interface ResolvedWorkoutExercise {
  name: string;
  catalogId: Id<"exerciseCatalog"> | null;
  notes: string | null;
  sets: z.infer<typeof workoutSessionInput>["exercises"][number]["sets"];
}

export interface ResolvedWorkoutSession {
  label: string;
  notes: string | null;
  exercises: ResolvedWorkoutExercise[];
}

export function sortedExercises(workout: WorkoutDoc): WorkoutExercise[] {
  return [...workout.exercises]
    .sort((a, b) => a.sort - b.sort)
    .map((exercise) => ({
      ...exercise,
      sets: [...exercise.sets].sort((a, b) => a.setIndex - b.setIndex),
    }));
}

export function nextExerciseSort(workout: WorkoutDoc): number {
  return workout.exercises.reduce(
    (max, exercise) => Math.max(max, exercise.sort + 1),
    0,
  );
}

export function nextSetIndex(exercise: WorkoutExercise): number {
  return exercise.sets.reduce((max, set) => Math.max(max, set.setIndex), 0) + 1;
}

export function historySet(set: WorkoutSet): HistorySet {
  return {
    reps: set.reps ?? null,
    weight: set.weight ?? null,
    per_side: set.perSide,
  };
}

export async function getLiveWorkout(
  ctx: QueryCtx,
  userId: Id<"users">,
  day: string,
): Promise<WorkoutDoc | null> {
  return firstLive(
    await ctx.db
      .query("workouts")
      .withIndex("by_user_day", (q) =>
        q.eq("userId", userId).eq("logicalDay", day),
      )
      .collect(),
  );
}

export async function recentLiveWorkouts(
  ctx: QueryCtx,
  userId: Id<"users">,
  limit: number,
  beforeDay?: string,
): Promise<WorkoutDoc[]> {
  const query = ctx.db
    .query("workouts")
    .withIndex("by_user_day", (q) =>
      beforeDay === undefined
        ? q.eq("userId", userId)
        : q.eq("userId", userId).lt("logicalDay", beforeDay),
    )
    .order("desc");
  const found: WorkoutDoc[] = [];
  for await (const workout of query) {
    if (!isLive(workout)) continue;
    found.push(workout);
    if (found.length >= limit) break;
  }
  return found;
}

export async function hydrateWorkout(
  ctx: QueryCtx,
  workout: WorkoutDoc,
): Promise<WorkoutView> {
  const exercises = await Promise.all(
    sortedExercises(workout).map(async (exercise) => {
      const catalog = exercise.exerciseCatalogId
        ? await ctx.db.get("exerciseCatalog", exercise.exerciseCatalogId)
        : null;
      return {
        ...exercise,
        gifPath: catalog?.gifPath ?? null,
        meta: catalog
          ? (formatExerciseMeta(
              catalog.equipment ?? null,
              catalog.target ?? null,
            ) ?? null)
          : null,
      };
    }),
  );
  return { ...workout, exercises };
}

export async function getOrCreateWorkout(
  ctx: UserMutationCtx,
  day: string,
  label?: string | null,
): Promise<{ id: Id<"workouts">; label: string | null }> {
  const existing = await getLiveWorkout(ctx, ctx.user._id, day);
  if (!existing) {
    const storedLabel = label?.trim() || undefined;
    const id = await ctx.db.insert("workouts", {
      userId: ctx.user._id,
      createdAt: Date.now(),
      logicalDay: day,
      label: storedLabel,
      exercises: [],
    });
    return { id, label: storedLabel ?? null };
  }
  if (label && label !== existing.label) {
    await ctx.db.patch("workouts", existing._id, { label });
    return { id: existing._id, label };
  }
  return { id: existing._id, label: existing.label ?? null };
}

export async function resolveWorkoutSession(
  resolve: ExerciseResolver,
  input: WorkoutSessionInput,
): Promise<ResolvedWorkoutSession> {
  const exercises: ResolvedWorkoutExercise[] = [];
  for (const exercise of input.exercises) {
    const resolved = await resolve(exercise.name, exercise.exercise_catalog_id);
    exercises.push({
      name: resolved.name,
      catalogId: resolved.catalogId,
      notes: exercise.notes?.trim() || null,
      sets: exercise.sets,
    });
  }
  return {
    label: input.session_type.trim(),
    notes: input.notes?.trim() || null,
    exercises,
  };
}

export async function insertWorkoutSession(
  ctx: UserMutationCtx,
  day: string,
  session: ResolvedWorkoutSession,
): Promise<Id<"workouts">> {
  const created = await getOrCreateWorkout(ctx, day, session.label);
  const workout = await ctx.db.get("workouts", created.id);
  if (!workout) throw new ConvexError("Workout not found");
  let sort = nextExerciseSort(workout);
  const added: WorkoutExercise[] = withKeys(
    session.exercises,
    workout.exercises.map((exercise) => exercise.key),
  ).map(({ value: exercise, key }) => ({
    key,
    name: exercise.name,
    sort: sort++,
    notes: exercise.notes ?? undefined,
    exerciseCatalogId: exercise.catalogId ?? undefined,
    sets: withKeys(exercise.sets).map(({ value: set, key: setKey }, index) => ({
      key: setKey,
      setIndex: index + 1,
      reps: set.reps ?? undefined,
      weight: set.weight ?? undefined,
      perSide: set.per_side,
      isPr: set.is_pr ?? false,
    })),
  }));
  await ctx.db.patch("workouts", workout._id, {
    exercises: [...workout.exercises, ...added],
    ...(session.notes ? { notes: session.notes } : {}),
  });
  return workout._id;
}

function pickPerWorkout(
  exercises: WorkoutExercise[],
  key: string,
): WorkoutExercise | undefined {
  return exercises
    .filter((exercise) => normalizeSearch(exercise.name) === key)
    .sort((a, b) => a.sort - b.sort)[0];
}

export async function exerciseSessions(
  ctx: QueryCtx,
  userId: Id<"users">,
  exerciseName: string,
  limit: number,
): Promise<ExerciseSessionSets[]> {
  const key = normalizeSearch(exerciseName);
  const recent = await recentLiveWorkouts(ctx, userId, WORKOUT_LOOKBACK);
  const sessions: ExerciseSessionSets[] = [];
  for (const workout of recent) {
    if (sessions.length >= limit) break;
    const picked = pickPerWorkout(sortedExercises(workout), key);
    if (picked)
      sessions.push({
        day: workout.logicalDay,
        sets: picked.sets.map(historySet),
      });
  }
  return sessions;
}

function preferredInWorkout(
  existing: WorkoutExercise,
  current: WorkoutExercise,
): WorkoutExercise {
  if (current.sets.length > existing.sets.length) return current;
  if (
    current.sets.length === existing.sets.length &&
    current.sort < existing.sort
  ) {
    return current;
  }
  return existing;
}

export async function workoutHistory(
  ctx: QueryCtx,
  userId: Id<"users">,
  beforeDay: string,
): Promise<WorkoutHistory> {
  const past = await recentLiveWorkouts(
    ctx,
    userId,
    WORKOUT_LOOKBACK,
    beforeDay,
  );
  if (past.length === 0) return { lastByName: {}, names: [], lastLabel: null };

  const lastByName = new Map<string, LastPerformance>();
  const frequency = new Map<
    string,
    { count: number; displayName: string; lastSeen: string }
  >();

  for (const workout of past) {
    const byName = new Map<string, WorkoutExercise>();
    for (const exercise of sortedExercises(workout)) {
      const key = normalizeSearch(exercise.name);
      const seen = frequency.get(key);
      if (seen) seen.count += 1;
      else
        frequency.set(key, {
          count: 1,
          displayName: exercise.name,
          lastSeen: workout.logicalDay,
        });
      const existing = byName.get(key);
      byName.set(
        key,
        existing ? preferredInWorkout(existing, exercise) : exercise,
      );
    }
    for (const [key, exercise] of byName) {
      if (lastByName.has(key) || exercise.sets.length === 0) continue;
      const sets = exercise.sets.map(historySet);
      lastByName.set(key, {
        day: workout.logicalDay,
        displayName: exercise.name,
        sets,
        top: topSet(sets),
      });
    }
  }

  const names = [...frequency.values()]
    .sort((a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, WORKOUT_HISTORY_NAMES)
    .map((entry) => entry.displayName);

  return {
    lastByName: Object.fromEntries(lastByName),
    names,
    lastLabel: past[0].label ?? null,
  };
}

export function findExercise(
  workout: WorkoutDoc,
  exerciseKey: string,
): WorkoutExercise {
  const exercise = workout.exercises.find(
    (candidate) => candidate.key === exerciseKey,
  );
  if (!exercise) throw new ConvexError("Not found");
  return exercise;
}

export function replaceExercise(
  workout: WorkoutDoc,
  exerciseKey: string,
  update: (exercise: WorkoutExercise) => WorkoutExercise | null,
): WorkoutExercise[] {
  return workout.exercises.flatMap((exercise) => {
    if (exercise.key !== exerciseKey) return [exercise];
    const next = update(exercise);
    return next ? [next] : [];
  });
}
