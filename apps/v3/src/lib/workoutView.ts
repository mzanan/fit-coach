import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

import { DEFAULT_SPLIT } from "@/lib/constants";
import { formatDayLabel } from "@/lib/dates";
import type { HistorySet } from "@/lib/workoutHistory";

export type WorkoutViewData = NonNullable<FunctionReturnType<typeof api.workouts.forDay>>;
export type ExerciseViewData = WorkoutViewData["exercises"][number];
export type WorkoutSetViewData = ExerciseViewData["sets"][number];
export type WorkoutHistoryData = FunctionReturnType<typeof api.workouts.history>;
export type TodaysRoutineData = FunctionReturnType<typeof api.routine.today>;
export type ExerciseOptionData = FunctionReturnType<
  typeof api.exerciseCatalog.search
>["items"][number];

export const EMPTY_HISTORY: WorkoutHistoryData = {
  lastByName: {},
  names: [],
  lastLabel: null,
};

export function toHistorySet(
  set: Pick<WorkoutSetViewData, "reps" | "weight" | "perSide">,
): HistorySet {
  return {
    reps: set.reps ?? null,
    weight: set.weight ?? null,
    per_side: set.perSide,
  };
}

export function suggestSplit(lastLabel: string | null): string {
  const lastIndex = lastLabel
    ? DEFAULT_SPLIT.findIndex((s) => s === lastLabel)
    : -1;
  return lastIndex === -1
    ? DEFAULT_SPLIT[0]
    : DEFAULT_SPLIT[(lastIndex + 1) % DEFAULT_SPLIT.length];
}

export function countSets(exercises: { sets: unknown[] }[]): number {
  return exercises.reduce((n, ex) => n + ex.sets.length, 0);
}

export function workoutDescription(
  day: string,
  workout: { label?: string; exercises: { sets: unknown[] }[] } | null,
): string {
  const dayLabel = formatDayLabel(day, day);
  if (!workout) return dayLabel;
  const setCount = countSets(workout.exercises);
  return `${dayLabel} · ${workout.label ?? "Session"}${
    setCount > 0 ? ` · ${setCount} sets` : ""
  }`;
}
