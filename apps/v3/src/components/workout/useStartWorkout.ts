"use client";

import { api } from "@convex/_generated/api";
import { useMutation } from "convex/react";

import { useAction } from "@/hooks/useAction";

export function useStartWorkout(day: string) {
  const { pending, run } = useAction();
  const ensure = useMutation(api.workouts.ensure);
  const startFromRoutine = useMutation(api.routine.startFromRoutine);

  return {
    pending,
    start: (label?: string) =>
      run(() => ensure({ day, label }), { success: "Workout started" }),
    startRoutine: () =>
      run(() => startFromRoutine({ day }), { success: "Workout started" }),
  };
}
