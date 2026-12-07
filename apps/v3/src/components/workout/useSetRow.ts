"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";

import { useAction } from "@/hooks/useAction";

export function useSetRow(
  workoutId: Id<"workouts">,
  exerciseKey: string,
  setKey: string,
) {
  const { pending, run } = useAction();
  const toggleSetPr = useMutation(api.workouts.toggleSetPr);
  const deleteSet = useMutation(api.workouts.deleteSet);

  return {
    pending,
    togglePr: () => run(() => toggleSetPr({ workoutId, exerciseKey, setKey })),
    remove: () => run(() => deleteSet({ workoutId, exerciseKey, setKey })),
  };
}
