"use client";

import { DeleteWorkoutButton } from "@/components/workout/DeleteWorkoutButton";
import { WorkoutScreen } from "@/components/workout/WorkoutScreen";
import { WorkoutSkeleton } from "@/components/workout/WorkoutSkeleton";
import { useWorkoutPageView } from "@/components/workout/useWorkoutPageView";
import { Page } from "@/components/ui/Page";

export function WorkoutPageView() {
  const view = useWorkoutPageView();
  if (!view) return <WorkoutSkeleton />;

  return (
    <Page
      title="Workout"
      description={view.description}
      action={
        view.workout ? <DeleteWorkoutButton workoutId={view.workout._id} /> : null
      }
    >
      <WorkoutScreen
        workout={view.workout}
        day={view.day}
        history={view.history}
        historyAvailable={view.historyAvailable}
        suggestedSplit={view.suggestedSplit}
        routine={view.routine}
      />
    </Page>
  );
}
