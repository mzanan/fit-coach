"use client";

import type { Id } from "@convex/_generated/dataModel";
import { BigNumberField } from "@/components/ui/BigNumberField";
import { Button } from "@/components/ui/Button";
import { ToggleChip } from "@/components/ui/ToggleChip";
import { Surface } from "@/components/ui/Surface";
import type { HistorySet } from "@/lib/workoutHistory";
import type { WorkoutSetViewData } from "@/lib/workoutView";
import { useAddSet } from "@/components/workout/useAddSet";

export function AddSetForm({
  workoutId,
  exerciseKey,
  setCount,
  lastCurrentSet,
  lastSessionTop,
}: {
  workoutId: Id<"workouts">;
  exerciseKey: string;
  setCount: number;
  lastCurrentSet: WorkoutSetViewData | null;
  lastSessionTop: HistorySet | null;
}) {
  const { reps, setReps, weight, setWeight, perSide, setPerSide, pending, submit } =
    useAddSet({ workoutId, exerciseKey, lastCurrentSet, lastSessionTop });

  return (
    <Surface level="sunken" radius="lg" pad="tight" className="flex h-full flex-col">
      <span className="eyebrow">SET {setCount + 1}</span>
      <form onSubmit={submit} className="mt-2 flex flex-1 flex-col justify-between">
        <div className="flex gap-2">
          <BigNumberField
            id={`${exerciseKey}-reps`}
            label="REPS"
            inputMode="numeric"
            value={reps}
            onChange={setReps}
            placeholder="0"
          />
          <BigNumberField
            id={`${exerciseKey}-kg`}
            label="KG"
            inputMode="decimal"
            step={0.5}
            value={weight}
            onChange={setWeight}
            placeholder="BW"
          />
        </div>
        <div className="mt-2 flex gap-2">
          <ToggleChip
            tone="neutral"
            pressedState={perSide}
            onPressedChange={setPerSide}
            className="shrink-0"
          >
            Per side
          </ToggleChip>
          <Button
            type="submit"
            variant="solid"
            size="md"
            className="flex-1"
            disabled={pending || (reps.trim() === "" && weight.trim() === "")}
          >
            Add set
          </Button>
        </div>
      </form>
    </Surface>
  );
}
