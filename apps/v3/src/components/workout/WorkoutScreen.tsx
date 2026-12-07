import { AddExercise } from "@/components/workout/AddExercise";
import { ExerciseCard } from "@/components/workout/ExerciseCard";
import { StartWorkout } from "@/components/workout/StartWorkout";
import { EmptyState } from "@/components/ui/EmptyState";
import { EXERCISE_MEDIA_ATTRIBUTION } from "@/lib/exercises";
import type {
  TodaysRoutineData,
  WorkoutHistoryData,
  WorkoutViewData,
} from "@/lib/workoutView";

export function WorkoutScreen({
  workout,
  day,
  history,
  historyAvailable,
  suggestedSplit,
  routine,
}: {
  workout: WorkoutViewData | null;
  day: string;
  history: WorkoutHistoryData;
  historyAvailable: boolean;
  suggestedSplit: string;
  routine: TodaysRoutineData | null;
}) {
  if (!workout) {
    return (
      <StartWorkout
        day={day}
        lastLabel={history.lastLabel}
        suggestedSplit={suggestedSplit}
        routine={routine}
      />
    );
  }

  return (
    <div className="space-y-tight">
      <AddExercise
        workoutId={workout._id}
        existingNames={workout.exercises.map((ex) => ex.name)}
      />

      {workout.exercises.length === 0 ? (
        <EmptyState
          size="sm"
          title="No exercises yet"
          body="Add your first exercise and start logging sets."
        />
      ) : (
        workout.exercises.map((ex, i) => (
          <ExerciseCard
            key={ex.key}
            workoutId={workout._id}
            exercise={ex}
            day={day}
            history={history}
            historyAvailable={historyAvailable}
            index={i}
          />
        ))
      )}

      {workout.exercises.some((ex) => ex.gifPath) ? (
        <p className="mt-block text-center text-eyebrow text-muted-foreground">
          {EXERCISE_MEDIA_ATTRIBUTION}
        </p>
      ) : null}
    </div>
  );
}
