"use client";

import { X } from "lucide-react";

import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/Button";
import { ToggleChip } from "@/components/ui/ToggleChip";
import { useSetRow } from "@/components/workout/useSetRow";
import type { WorkoutSetViewData } from "@/lib/workoutView";

export function SetRow({
  workoutId,
  exerciseKey,
  set,
}: {
  workoutId: Id<"workouts">;
  exerciseKey: string;
  set: WorkoutSetViewData;
}) {
  const { pending, togglePr, remove } = useSetRow(workoutId, exerciseKey, set.key);

  const weight =
    set.weight == null ? "BW" : `${set.weight} kg${set.perSide ? "/side" : ""}`;

  return (
    <div className="flex min-h-11 items-center gap-2">
      <span className="num w-7 shrink-0 text-meta text-faint">#{set.setIndex}</span>
      <span className="num min-w-0 flex-1 text-body">
        {set.reps ?? "-"} x {weight}
      </span>
      <ToggleChip
        size="sm"
        tone="brand"
        pressedState={set.isPr}
        onPressedChange={() => togglePr()}
        disabled={pending}
        className="min-w-12"
        aria-label={`Mark set ${set.setIndex} as personal record`}
      >
        PR
      </ToggleChip>
      <Button
        variant="danger"
        size="icon"
        aria-label={`Delete set ${set.setIndex}`}
        disabled={pending}
        onClick={remove}
      >
        <X className="size-[18px]" strokeWidth={1.5} />
      </Button>
    </div>
  );
}
