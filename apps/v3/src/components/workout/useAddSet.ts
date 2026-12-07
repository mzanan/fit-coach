"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";

import { prefillFrom } from "@/lib/setPrefill";
import type { HistorySet } from "@/lib/workoutHistory";
import type { WorkoutSetViewData } from "@/lib/workoutView";
import { useAction } from "@/hooks/useAction";

export function useAddSet({
  workoutId,
  exerciseKey,
  lastCurrentSet,
  lastSessionTop,
}: {
  workoutId: Id<"workouts">;
  exerciseKey: string;
  lastCurrentSet: WorkoutSetViewData | null;
  lastSessionTop: HistorySet | null;
}) {
  const [initial] = useState(() => prefillFrom(lastCurrentSet, lastSessionTop));
  const [reps, setReps] = useState(initial.reps);
  const [weight, setWeight] = useState(initial.weight);
  const [perSide, setPerSide] = useState(initial.perSide);
  const { pending, run } = useAction();
  const addSet = useMutation(api.workouts.addSet);

  const latest = useRef({ lastCurrentSet, lastSessionTop });
  useEffect(() => {
    latest.current = { lastCurrentSet, lastSessionTop };
  });
  const lastCurrentSetKey = lastCurrentSet?.key ?? null;

  useEffect(() => {
    if (!lastCurrentSetKey) return;
    const filled = prefillFrom(latest.current.lastCurrentSet, latest.current.lastSessionTop);
    setReps(filled.reps);
    setWeight(filled.weight);
    setPerSide(filled.perSide);
  }, [lastCurrentSetKey]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reps.trim() === "" && weight.trim() === "") return;
    run(() =>
      addSet({
        workoutId,
        exerciseKey,
        reps: reps === "" ? null : Number(reps),
        weight: weight === "" ? null : Number(weight),
        perSide,
      }),
    );
  }

  return { reps, setReps, weight, setWeight, perSide, setPerSide, pending, submit };
}
