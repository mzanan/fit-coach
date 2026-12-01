import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";

import {
  HISTORY_RESULT_TOOLS,
  parseToolParts,
  answerOf,
  replayAssistant,
  serializeToolParts,
  textTurns,
  turnToolParts,
  withFinalAnswer,
} from "@/lib/ai/historyParts";

function call(id: string, toolName: string, input: unknown = {}): ModelMessage {
  return {
    role: "assistant",
    content: [{ type: "tool-call", toolCallId: id, toolName, input }],
  } as ModelMessage;
}

function result(id: string, toolName: string, value: unknown): ModelMessage {
  return {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: id,
        toolName,
        output: { type: "json", value },
      },
    ],
  } as ModelMessage;
}

const answer = {
  role: "assistant",
  content: [{ type: "text", text: "Anoté el edamame." }],
} as ModelMessage;

describe("turnToolParts", () => {
  it("keeps write results and leaves read results out", () => {
    const parts = turnToolParts(
      [
        call("a", "search_catalog", { queries: ["edamame"] }),
        result("a", "search_catalog", { items: ["big list"] }),
        call("b", "log_meal", { item_name: "Edamame" }),
        result("b", "log_meal", { logged: true }),
        answer,
      ],
      HISTORY_RESULT_TOOLS,
    );
    const outputs = parts
      .filter((message) => message.role === "tool")
      .flatMap(
        (message) =>
          message.content as { toolName: string; output: { type: string } }[],
      );
    expect(
      outputs.find((part) => part.toolName === "log_meal")?.output.type,
    ).toBe("json");
    expect(
      outputs.find((part) => part.toolName === "search_catalog")?.output.type,
    ).toBe("text");
    expect(parts.at(-1)).toEqual(answer);
  });

  it("drops calls without a result and approval parts", () => {
    const parts = turnToolParts(
      [
        call("x", "close_day", { steps: 9000 }),
        {
          role: "tool",
          content: [
            { type: "tool-approval-response", approvalId: "p", approved: true },
          ],
        } as unknown as ModelMessage,
      ],
      HISTORY_RESULT_TOOLS,
    );
    expect(parts).toEqual([]);
  });
});

describe("replayAssistant", () => {
  it("falls back to the stored text when there are no tool parts", () => {
    expect(replayAssistant("hola", undefined)).toEqual([
      { role: "assistant", content: "hola" },
    ]);
  });

  it("never replays the stored receipts when the turn ended on a tool result", () => {
    const parts = [
      call("b", "log_meal"),
      result("b", "log_meal", { logged: true }),
    ];
    expect(replayAssistant("Logged Edamame", parts)).toEqual(parts);
  });

  it("uses the model's own answer instead of the stored text with receipts", () => {
    const parts = [
      call("b", "log_meal"),
      result("b", "log_meal", { logged: true }),
      answer,
    ];
    expect(
      replayAssistant("Logged Edamame\n\nAnoté el edamame.", parts),
    ).toEqual(parts);
  });
});

describe("parseToolParts", () => {
  it("reads only a non-empty array", () => {
    expect(parseToolParts(null)).toBeUndefined();
    expect(parseToolParts("not json")).toBeUndefined();
    expect(parseToolParts("[]")).toBeUndefined();
    expect(parseToolParts(JSON.stringify([answer]))).toEqual([answer]);
  });

  it("drops a stored history whose shape the SDK would reject", () => {
    const broken = [
      { role: "assistant", content: [{ type: "tool-call", toolCallId: 7 }] },
    ];
    expect(parseToolParts(JSON.stringify(broken))).toBeUndefined();
  });

  it("round-trips what serializeToolParts stores", () => {
    const parts = turnToolParts(
      [
        call("b", "log_meal", { item_name: "Edamame" }),
        result("b", "log_meal", { logged: true }),
        answer,
      ],
      HISTORY_RESULT_TOOLS,
    );
    expect(parseToolParts(serializeToolParts(parts))).toEqual(parts);
    expect(serializeToolParts([])).toBeNull();
  });
});

describe("turnToolParts provider metadata", () => {
  it("keeps only the fields a replay needs", () => {
    const withMetadata = {
      role: "assistant",
      content: [
        {
          type: "tool-call",
          toolCallId: "b",
          toolName: "log_meal",
          input: {},
          providerOptions: { openrouter: { reasoning_details: ["signed"] } },
        },
      ],
    } as ModelMessage;
    const parts = turnToolParts(
      [withMetadata, result("b", "log_meal", { logged: true })],
      HISTORY_RESULT_TOOLS,
    );
    expect(JSON.stringify(parts)).not.toContain("reasoning_details");
  });
});

describe("textTurns", () => {
  it("keeps only plain text so a call without tools carries no tool blocks", () => {
    const turns = textTurns([
      { role: "user", content: "anotá edamame" },
      call("b", "log_meal"),
      result("b", "log_meal", { logged: true }),
      answer,
    ]);
    expect(turns).toEqual([
      { role: "user", content: "anotá edamame" },
      { role: "assistant", content: "Anoté el edamame." },
    ]);
  });
});

describe("withFinalAnswer", () => {
  const tools = [call("b", "log_meal"), result("b", "log_meal", { logged: true })];

  it("replaces the model's last answer so app notices reach the next turn", () => {
    const notice = "Nothing was logged.\n\nAnoté el edamame.";
    expect(withFinalAnswer([...tools, answer], notice)).toEqual([
      ...tools,
      { role: "assistant", content: notice },
    ]);
    expect(answerOf(withFinalAnswer([...tools, answer], notice))).toBe(notice);
  });

  it("keeps a continued answer once", () => {
    const part2 = {
      role: "assistant",
      content: [{ type: "text", text: "PART2" }],
    } as ModelMessage;
    const stored = withFinalAnswer([...tools, answer, part2], "Anoté el edamame. PART2");
    expect(stored).toEqual([
      ...tools,
      { role: "assistant", content: "Anoté el edamame. PART2" },
    ]);
  });

  it("adds the answer when the turn ended on a tool result", () => {
    expect(withFinalAnswer(tools, "Anoté el edamame.")).toEqual([
      ...tools,
      { role: "assistant", content: "Anoté el edamame." },
    ]);
    expect(answerOf(tools)).toBe("");
  });
});
