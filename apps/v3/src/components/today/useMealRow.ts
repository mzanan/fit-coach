"use client";

import type { Id } from "@convex/_generated/dataModel";
import { useState } from "react";

import {
  useMealMutations,
  type MealInput,
} from "@/components/today/useMealMutations";
import { useAction } from "@/hooks/useAction";

export function useMealRow(id: Id<"meals">) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useAction();
  const meals = useMealMutations();

  function remove() {
    run(() => meals.remove(id));
  }

  function save(input: MealInput) {
    run(() => meals.update(id, input), {
      success: "Meal updated",
      onDone: () => setEditing(false),
    });
  }

  return {
    editing,
    setEditing,
    confirming,
    setConfirming,
    pending,
    remove,
    save,
  };
}
