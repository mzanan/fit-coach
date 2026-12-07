import type { HistorySet } from "@/lib/workoutHistory";
import type { WorkoutSetViewData } from "@/lib/workoutView";

export function prefillFrom(
  lastCurrentSet: WorkoutSetViewData | null,
  lastSessionTop: HistorySet | null,
) {
  const source = lastCurrentSet
    ? {
        reps: lastCurrentSet.reps,
        weight: lastCurrentSet.weight,
        perSide: lastCurrentSet.perSide,
      }
    : lastSessionTop
      ? {
          reps: lastSessionTop.reps,
          weight: lastSessionTop.weight,
          perSide: lastSessionTop.per_side,
        }
      : null;
  return {
    reps: source?.reps != null ? String(source.reps) : "",
    weight: source?.weight != null ? String(source.weight) : "",
    perSide: source?.perSide ?? false,
  };
}
