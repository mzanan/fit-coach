import { describe, expect, it } from "vitest";

import { deterministicSnapshotReply } from "@/lib/ai/coachReplyText";
import {
  TARGETS_NOT_SET_MODEL_LINE,
  TARGETS_NOT_SET_USER_LINE,
} from "@/lib/ai/snapshotText";

describe("deterministicSnapshotReply", () => {
  it("shows the user a plain targets line instead of the model instruction", () => {
    const reply = deterministicSnapshotReply([
      TARGETS_NOT_SET_MODEL_LINE,
      "Today totals: protein 0g.",
    ]);
    expect(reply).toContain(TARGETS_NOT_SET_USER_LINE);
    expect(reply).not.toContain("set_targets");
    expect(reply).toContain("Today totals: protein 0g.");
  });
});
