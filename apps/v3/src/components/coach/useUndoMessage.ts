"use client";

import { useState } from "react";
import { toast } from "sonner";

export function useUndoMessage(messageId: string, onUndone: (content: string) => void) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function undo() {
    setPending(true);
    try {
      const res = await fetch(`/api/coach/message/${encodeURIComponent(messageId)}/undo`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { content?: string; error?: string };
      if (!res.ok || data.content === undefined) {
        toast.error(data.error ?? "Could not undo");
        return;
      }
      onUndone(data.content);
      toast.success("Undone");
    } catch {
      toast.error("Could not undo");
    } finally {
      setPending(false);
    }
  }

  return { open, setOpen, pending, undo };
}
