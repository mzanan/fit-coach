import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/provider", () => ({
  chat: (_ref: unknown, _messages: unknown, _max: number, signal: AbortSignal) =>
    new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
}));

import type { ModelRef } from "@/lib/ai/aiCredentials";
import { detectReplyLanguage } from "@/lib/ai/replyLanguage";

const ref = { provider: "explabs", model: "claude-haiku-5.5" } as unknown as ModelRef;

describe("detectReplyLanguage", () => {
  it("gives up when the user presses Stop", async () => {
    const stop = new AbortController();
    const pending = detectReplyLanguage(ref, "How much protein do I have left?", [], stop.signal);
    stop.abort();
    await expect(pending).resolves.toBeNull();
  });

  it("gives up on a hung model call after the time limit", async () => {
    const started = Date.now();
    await expect(detectReplyLanguage(ref, "How much protein do I have left?", [])).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(5000);
  }, 10_000);
});
