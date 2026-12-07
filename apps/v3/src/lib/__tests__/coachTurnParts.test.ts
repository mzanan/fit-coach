import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";

import {
  finalAnswerText,
  pendingApprovalCalls,
  trimCoachHistory,
  turnWrites,
} from "@/lib/ai/coachTurnParts";
import { answerText, type CoachTurnView } from "@/lib/coachTurnView";
import { capToolOutput, TOOL_OUTPUT_MAX_BYTES } from "@/lib/ai/toolOutputCap";

const callPart = (toolName: string, toolCallId = `${toolName}1`) => ({
  type: "tool-call",
  toolCallId,
  toolName,
  input: {},
});

const resultPart = (
  toolName: string,
  value: unknown,
  toolCallId = `${toolName}1`,
) => ({
  type: "tool-result",
  toolCallId,
  toolName,
  output: { type: "json", value },
});

describe("pendingApprovalCalls", () => {
  it("returns requests without a response", () => {
    const messages = [
      {
        message: {
          role: "assistant",
          content: [
            callPart("close_day"),
            {
              type: "tool-approval-request",
              approvalId: "a1",
              toolCallId: "close_day1",
            },
          ],
        },
      },
    ];
    expect(pendingApprovalCalls(messages)).toEqual([
      {
        approvalId: "a1",
        toolCallId: "close_day1",
        toolName: "close_day",
        input: {},
      },
    ]);
    const answered = [
      ...messages,
      {
        message: {
          role: "tool",
          content: [
            {
              type: "tool-approval-response",
              approvalId: "a1",
              approved: true,
            },
          ],
        },
      },
    ];
    expect(pendingApprovalCalls(answered)).toEqual([]);
  });
});

describe("turnWrites", () => {
  it("collects write outputs, memory writes and catalog searches", () => {
    const writes = turnWrites([
      {
        message: {
          role: "assistant",
          content: [callPart("search_catalog"), callPart("log_estimated_meal")],
        },
      },
      {
        message: {
          role: "tool",
          content: [
            resultPart("search_catalog", { items: [] }),
            resultPart("log_estimated_meal", { logged: true }),
            resultPart("memory", {
              result: "ok",
              write: { receipt: "Remembered" },
            }),
          ],
        },
      },
    ]);
    expect(writes.attempted).toBe(true);
    expect(writes.searchedCatalog).toBe(true);
    expect(writes.outputs).toMatchObject([
      { toolName: "log_estimated_meal", logged: true },
    ]);
    expect(writes.memory).toEqual([{ kind: "memory", receipt: "Remembered" }]);
  });

  it("finds the last assistant text", () => {
    expect(
      finalAnswerText([
        { message: { role: "assistant", content: "First" } },
        {
          message: {
            role: "assistant",
            content: [{ type: "text", text: "Last" }],
          },
        },
      ]),
    ).toBe("Last");
  });
});

describe("trimCoachHistory", () => {
  const turn = (n: number): ModelMessage[] => [
    { role: "user", content: `q${n}` },
    {
      role: "assistant",
      content: [
        {
          type: "tool-call",
          toolCallId: `s${n}`,
          toolName: "search_catalog",
          input: {},
        },
      ],
    },
    {
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: `s${n}`,
          toolName: "search_catalog",
          output: { type: "json", value: {} },
        },
      ],
    },
    { role: "assistant", content: `a${n}` },
  ];

  it("keeps the last turns and strips read tool parts", () => {
    const history = [1, 2, 3].flatMap(turn);
    expect(trimCoachHistory(history, false, 2)).toEqual([
      { role: "user", content: "q2" },
      { role: "assistant", content: "a2" },
      { role: "user", content: "q3" },
      { role: "assistant", content: "a3" },
    ]);
  });

  it("keeps the turn being continued whole", () => {
    const history = [1, 2].flatMap(turn);
    expect(trimCoachHistory(history, true, 2).slice(2)).toEqual(turn(2));
  });
});

describe("answerText", () => {
  const base: CoachTurnView = {
    runId: "r",
    order: 0,
    ended: true,
    outcome: "answered",
    hiddenPrompt: false,
    ruleBased: false,
    receipts: "",
    notice: "",
    warning: "",
    failure: null,
    learned: [],
    undone: false,
  };

  it("streams as is while the turn is open", () => {
    expect(answerText({ ...base, ended: false, receipts: "Saved" }, "Hi")).toBe(
      "Hi",
    );
  });

  it("leads with receipts once the turn ends", () => {
    expect(answerText({ ...base, receipts: "Saved" }, "Done")).toContain(
      "Saved",
    );
  });

  it("shows the failure when nothing was saved", () => {
    expect(
      answerText({ ...base, outcome: "failed", failure: "Down" }, ""),
    ).toBe("Down");
  });
});

describe("capToolOutput", () => {
  it("replaces an output over the cap", () => {
    const big = "x".repeat(TOOL_OUTPUT_MAX_BYTES + 1);
    expect(capToolOutput({ big })).not.toEqual({ big });
    expect(capToolOutput({ small: 1 })).toEqual({ small: 1 });
  });
});
