"use client";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useState } from "react";

import { useAction } from "@/hooks/useAction";

export function useRoutineSlot(slots: Doc<"routineSlots">[], initialWeekday: number) {
  const [weekday, setWeekday] = useState(initialWeekday);
  const { pending, run } = useAction();
  const saveSlot = useMutation(api.routine.saveSlot);
  const deleteSlot = useMutation(api.routine.deleteSlot);
  const slot = slots.find((s) => s.weekday === weekday) ?? null;

  function saveLabel(label: string) {
    const trimmed = label.trim();
    if (!trimmed) return;
    run(() => saveSlot({ weekday, label: trimmed }), {
      success: "Day saved",
    });
  }

  function removeSlot() {
    run(() => deleteSlot({ weekday }), { success: "Day removed" });
  }

  return { weekday, setWeekday, slot, pending, saveLabel, removeSlot };
}
