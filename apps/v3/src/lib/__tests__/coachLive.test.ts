import { describe, expect, it } from "vitest";
import { withLiveMessages } from "../coachLive";

const saved = {
  id: "m1",
  role: "user",
  order: 3,
  stepOrder: 0,
  text: "hola",
  parts: [{ type: "text", text: "hola" }],
};

describe("withLiveMessages", () => {
  it("returns the saved messages when nothing is streaming", () => {
    expect(withLiveMessages([saved], [])).toEqual([saved]);
  });

  it("appends the streaming text as the turn's last assistant message", () => {
    const [, live] = withLiveMessages(
      [saved],
      [{ id: "l1", order: 3, text: "Hol" }],
    );
    expect(live).toMatchObject({
      role: "assistant",
      order: 3,
      text: "Hol",
      parts: [{ type: "text", text: "Hol", state: "streaming" }],
    });
    expect(live.stepOrder).toBeGreaterThan(saved.stepOrder);
  });

  it("skips a live row that has no text yet", () => {
    expect(
      withLiveMessages([saved], [{ id: "l1", order: 3, text: "" }]),
    ).toEqual([saved]);
  });
});
