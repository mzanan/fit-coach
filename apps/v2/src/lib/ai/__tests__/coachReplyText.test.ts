import { describe, expect, it } from "vitest";

import { askOf, latestTurn } from "@/lib/ai/coachReplyText";

describe("latestTurn", () => {
  it("names the detected language of the user's own message", () => {
    expect(latestTurn("How much protein do I have left today?", "English", "Spanish")).toBe(
      "How much protein do I have left today?\n\n(Reply in English.)",
    );
  });

  it("leaves the message alone when the language is unknown", () => {
    expect(latestTurn("ok", null, "Spanish")).toBe("ok");
  });

  it("uses the Settings language only when the coach speaks first", () => {
    expect(latestTurn(undefined, null, "Spanish")).toBe(`${askOf()}\n\nReply in Spanish.`);
    expect(latestTurn("  ", null, null)).toBe(askOf());
  });
});
