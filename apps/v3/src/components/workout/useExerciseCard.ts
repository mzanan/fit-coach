"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useState } from "react";

import { useAction } from "@/hooks/useAction";
import { normalizeSearch } from "@/lib/search";
import { beatsLast, topSet } from "@/lib/workoutHistory";
import {
  toHistorySet,
  type ExerciseViewData,
  type WorkoutHistoryData,
} from "@/lib/workoutView";

export function useExerciseCard(
  workoutId: Id<"workouts">,
  exercise: ExerciseViewData,
  history: WorkoutHistoryData,
) {
  const { pending, run } = useAction();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const deleteExercise = useMutation(api.workouts.deleteExercise);

  const last = history.lastByName[normalizeSearch(exercise.name)] ?? null;
  const currentSets = exercise.sets.map(toHistorySet);
  const comparableSets = last
    ? currentSets.filter((s) => s.per_side === last.top?.per_side)
    : currentSets;
  const bestCurrent = topSet(comparableSets);
  const delta = last ? beatsLast(bestCurrent, last.top) : null;

  return {
    pending,
    confirmOpen,
    setConfirmOpen,
    sheetOpen,
    setSheetOpen,
    last,
    bestCurrent,
    delta,
    remove: () =>
      run(() => deleteExercise({ workoutId, exerciseKey: exercise.key })),
  };
}
