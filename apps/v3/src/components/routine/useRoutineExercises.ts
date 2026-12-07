"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useQuery } from "convex-helpers/react";
import { useMutation } from "convex/react";

import { useAction } from "@/hooks/useAction";

export interface RoutineExerciseSaveValues {
  id?: Id<"routineExercises">;
  name: string;
  exerciseCatalogId: string | null;
  targetSets: number;
  targetReps: number;
  currentWeight: number | null;
  perSide: boolean;
  incrementKg: number;
}

export function useRoutineExercises(label: string) {
  const { pending, run } = useAction();
  const query = useQuery(api.routine.exercises, { label });
  const saveExercise = useMutation(api.routine.saveExercise);
  const deleteExercise = useMutation(api.routine.deleteExercise);
  const reorderExercises = useMutation(api.routine.reorderExercises);

  if (query.isError) throw query.error;
  const exercises = query.data;
  const sorted = exercises ? [...exercises].sort((a, b) => a.sort - b.sort) : undefined;

  function save(values: RoutineExerciseSaveValues) {
    if (!sorted) return;
    const existing = values.id ? sorted.find((e) => e._id === values.id) : undefined;
    run(
      () =>
        saveExercise({
          ...values,
          label,
          sort: values.id ? existing?.sort : sorted.length,
        }),
      { success: "Exercise saved" },
    );
  }

  function remove(id: Id<"routineExercises">) {
    run(() => deleteExercise({ id }), { success: "Exercise removed" });
  }

  function move(id: Id<"routineExercises">, direction: -1 | 1) {
    if (!sorted) return;
    const index = sorted.findIndex((e) => e._id === id);
    const swapWith = index + direction;
    if (index === -1 || swapWith < 0 || swapWith >= sorted.length) return;
    const order = sorted.map((e, i) => ({ id: e._id, sort: i }));
    const tmp = order[index].sort;
    order[index].sort = order[swapWith].sort;
    order[swapWith].sort = tmp;
    run(() => reorderExercises({ order }));
  }

  return { sorted, pending, save, remove, move };
}
