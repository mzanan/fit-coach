import { describe, expect, it } from "vitest";

import { coachTranscript } from "@/lib/coachTranscript";
import type { CoachBubble } from "@/lib/coachTurnView";

function bubble(role: CoachBubble["role"], content: string): CoachBubble {
  return { id: content, role, content, generated: false, status: "done" };
}

describe("coachTranscript", () => {
  it("labels each turn and skips empty bubbles", () => {
    expect(
      coachTranscript([
        bubble("user", "desayuné avena"),
        bubble("assistant", "  "),
        bubble("assistant", "Listo."),
      ]),
    ).toBe("Me: desayuné avena\n\nCoach: Listo.");
  });
});
