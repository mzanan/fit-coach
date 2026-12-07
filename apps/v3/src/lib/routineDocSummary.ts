import type { Doc } from "@convex/_generated/dataModel";

import { routineExerciseSummary } from "@/lib/routineSummary";

export function routineDocSummary(exercise: Doc<"routineExercises">): string {
  return routineExerciseSummary({
    target_sets: exercise.targetSets,
    target_reps: exercise.targetReps,
    reps_max: exercise.repsMax ?? null,
    target_seconds: exercise.targetSeconds ?? null,
    target_rir: exercise.targetRir ?? null,
    rest_seconds: exercise.restSeconds ?? null,
    current_weight: exercise.currentWeight ?? null,
    per_side: exercise.perSide,
    increment_kg: exercise.incrementKg,
  });
}
