"use client";

import { Undo2 } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useUndoMessage } from "@/components/coach/useUndoMessage";

export function UndoButton({ messageId, onUndone }: { messageId: string; onUndone: (content: string) => void }) {
  const { open, setOpen, pending, undo } = useUndoMessage(messageId, onUndone);
  return (
    <>
      <Button variant="ghost" size="sm" pending={pending} onClick={() => setOpen(true)}>
        <Undo2 className="size-3.5" strokeWidth={1.5} />
        Undo
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Undo what this message saved?"
        body="Everything the coach saved in this message is removed."
        confirmLabel="Undo"
        tone="destructive"
        pending={pending}
        onConfirm={() => void undo()}
      />
    </>
  );
}
