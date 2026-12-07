export const UNDO_FAILURES: Record<
  "nothing" | "changed" | "unsupported" | "done" | "legacy",
  string
> = {
  nothing: "There is nothing to undo in this message.",
  changed: "This can no longer be undone: the data changed after it was saved.",
  unsupported: "This change cannot be undone from here.",
  done: "This message was already undone.",
  legacy: "This change cannot be undone from here.",
};

export const UNDONE_NOTE =
  "Undone by the user: nothing above is saved anymore.";
