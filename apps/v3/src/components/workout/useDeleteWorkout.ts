"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useState } from "react";

import { useAction } from "@/hooks/useAction";

export function useDeleteWorkout(workoutId: Id<"workouts">) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { pending, run } = useAction();
  const remove = useMutation(api.workouts.remove);

  return {
    confirmOpen,
    setConfirmOpen,
    pending,
    confirm: () => run(() => remove({ workoutId })),
  };
}
