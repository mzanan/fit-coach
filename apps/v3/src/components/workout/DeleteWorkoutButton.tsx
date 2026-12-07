"use client";

import { Trash2 } from "lucide-react";

import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useDeleteWorkout } from "@/components/workout/useDeleteWorkout";

export function DeleteWorkoutButton({ workoutId }: { workoutId: Id<"workouts"> }) {
  const { confirmOpen, setConfirmOpen, pending, confirm } =
    useDeleteWorkout(workoutId);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Delete session"
        disabled={pending}
        onClick={() => setConfirmOpen(true)}
      >
        <Trash2 className="size-[18px]" strokeWidth={1.5} />
      </Button>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this session?"
        body="Every exercise and set logged today goes with it."
        confirmLabel="Delete"
        tone="destructive"
        pending={pending}
        onConfirm={confirm}
      />
    </>
  );
}
