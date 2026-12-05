import { tool } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { WriteOutput } from "@/lib/ai/provider";

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

const MEAL_INPUT = { item_id: "ci_1", item_name: "Edamame", category: "lunch", portions: 1 };

function failsAfterToolCall() {
  let call = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      call += 1;
      if (call > 1) {
        return {
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: "stream-start", warnings: [] });
              controller.enqueue({ type: "text-start", id: "t1" });
              controller.enqueue({ type: "text-delta", id: "t1", delta: "Anot" });
              controller.error(new TypeError("terminated"));
            },
          }),
        };
      }
      const chunks = [
        { type: "stream-start", warnings: [] },
        { type: "tool-call", toolCallId: "call-1", toolName: "log_meal", input: JSON.stringify(MEAL_INPUT) },
        { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage: USAGE },
      ];
      return { stream: convertArrayToReadableStream(chunks as never[]) };
    },
  });
}

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@/lib/data/aiEvents", () => ({ logAiEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/ai/aiCredentials", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveModel: () => failsAfterToolCall(),
}));

const { chatToolsStream } = await import("@/lib/ai/provider");

describe("chatToolsStream write outputs", () => {
  it("reports a saved write before the connection drops mid-answer", async () => {
    const seen: WriteOutput[] = [];
    const tools = {
      log_meal: tool({
        inputSchema: z.object({
          item_id: z.string(),
          item_name: z.string(),
          category: z.string(),
          portions: z.number(),
        }),
        execute: async () => ({ logged: true, meal: { name: "Edamame" } }),
      }),
    };
    const run = chatToolsStream(
      { provider: "explabs", model: "claude-haiku-5.5", apiKey: "test", reasoningEffort: "low" },
      {
        userId: "user-1",
        instructions: "test",
        messages: [{ role: "user", content: "anotá Edamame" }],
        tools,
        writeTools: ["log_meal"],
        onEvent: () => undefined,
        onWriteOutput: (output) => seen.push(output),
      },
    );
    await expect(run).rejects.toThrow("terminated");
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ toolName: "log_meal", logged: true });
  });
});
