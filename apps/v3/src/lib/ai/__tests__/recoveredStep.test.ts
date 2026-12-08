import { describe, expect, it } from "vitest";
import { hasToolCall, recoveredStepMessages } from "../recoveredStep";

const call = (toolCallId: string, inThread?: boolean) => ({
  toolCallId,
  toolName: "close_day",
  input: '{"steps":9000}',
  output: '{"logged":true}',
  inThread,
});

describe("recoveredStepMessages", () => {
  it("rebuilds a fresh call as its tool call and result", () => {
    const messages = recoveredStepMessages([call("a")]);
    expect(messages.map((message) => message.role)).toEqual([
      "assistant",
      "tool",
    ]);
  });

  it("adds only the result of a call the thread already holds", () => {
    const messages = recoveredStepMessages([call("approved", true), call("b")]);
    expect(messages.map((message) => message.role)).toEqual([
      "tool",
      "assistant",
      "tool",
    ]);
    expect(JSON.stringify(messages[1])).not.toContain("approved");
  });
});

describe("hasToolCall", () => {
  it("finds a tool call already in the context", () => {
    const context = [
      { role: "user", content: "close my day" },
      {
        role: "assistant",
        content: [{ type: "tool-call", toolCallId: "close1" }],
      },
    ];
    expect(hasToolCall(context, "close1")).toBe(true);
    expect(hasToolCall(context, "other")).toBe(false);
  });
});
