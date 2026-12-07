"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useProfileView } from "@/hooks/useProfileView";
import {
  EMPTY_HISTORY,
  suggestSplit,
  workoutDescription,
} from "@/lib/workoutView";

export function useWorkoutPageView() {
  const profile = useProfileView();
  const day = profile?.today;
  const workout = useQuery(api.workouts.forDay, day ? { day } : "skip");
  const history = useQuery(api.workouts.history, day ? { beforeDay: day } : "skip");
  const needsRoutine = workout.isSuccess && workout.data === null;
  const routine = useQuery(
    api.routine.today,
    day && needsRoutine ? { day } : "skip",
  );

  if (workout.isError) throw workout.error;
  if (routine.isError) throw routine.error;
  if (!day || workout.isPending || history.isPending) return undefined;
  if (needsRoutine && routine.isPending) return undefined;

  const resolvedHistory = history.isSuccess ? history.data : EMPTY_HISTORY;

  return {
    day,
    workout: workout.data,
    routine: routine.isSuccess ? routine.data : null,
    history: resolvedHistory,
    historyAvailable: history.isSuccess,
    suggestedSplit: suggestSplit(resolvedHistory.lastLabel),
    description: workoutDescription(day, workout.data),
  };
}
