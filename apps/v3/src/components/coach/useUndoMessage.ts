"use client";

import { api } from "@convex/_generated/api";
import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";

import { convexErrorText } from "@/lib/convexErrorText";

export function useUndoMessage(runId: string) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const undoTurn = useMutation(api.coach.chat.undoTurn);

  async function undo() {
    setPending(true);
    try {
      const result = await undoTurn({ runId });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setOpen(false);
      toast.success("Undone");
    } catch (error) {
      toast.error(convexErrorText(error, "Could not undo"));
    } finally {
      setPending(false);
    }
  }

  return { open, setOpen, pending, undo };
}
