"use client";

import { useState } from "react";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";

import { useAction } from "@/hooks/useAction";

export function useCloseDay({ day, dayRow }: { day: string; dayRow: Doc<"days"> | null }) {
  const closed = dayRow?.closedAt != null;
  const [steps, setSteps] = useState(dayRow?.steps != null ? String(dayRow.steps) : "");
  const [notes, setNotes] = useState(dayRow?.notes ?? "");
  const [editing, setEditing] = useState(false);
  const { pending, run } = useAction();
  const closeDay = useMutation(api.days.close);

  function save() {
    const parsedSteps = steps.trim() === "" ? null : Number(steps);
    run(
      () =>
        closeDay({
          day,
          steps: parsedSteps,
          notes: notes.trim() || null,
        }),
      {
        success: closed ? "Day updated" : "Day closed",
        onDone: () => setEditing(false),
      },
    );
  }

  return {
    steps,
    setSteps,
    notes,
    setNotes,
    pending,
    editing,
    setEditing,
    closed,
    save,
  };
}
