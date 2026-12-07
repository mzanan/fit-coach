import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import {
  CALL_MAX_BYTES,
  byteSize,
  toBatches,
} from "../scripts/legacyImport/batches";
import {
  CHAT_REPLY_MAX_BYTES,
  CHAT_TEXT_MAX_BYTES,
  CHAT_TOOL_VALUE_MAX_BYTES,
  CLIPPED_NOTE,
  clipText,
  exchangeKey,
  mapCoachHistory,
  mapCoachMessage,
} from "../scripts/legacyImport/chatMappers";
import { CHAT_BATCH_MAX_EXCHANGES } from "../scripts/legacyImport/importChat";
import type { CoachMessageRow } from "../scripts/legacyImport/rows";

const base = Date.parse("2026-11-01T08:30:00.000Z");

function row(
  id: string,
  role: "user" | "assistant",
  minute: number,
  extra: Partial<CoachMessageRow> = {},
): CoachMessageRow {
  return {
    id,
    user_id: "legacy-user",
    role,
    content: `${role} ${id}`,
    generated: true,
    status: "done",
    tool_parts: null,
    created_at: new Date(base + minute * 60_000),
    ...extra,
  };
}

const toolTurn: ModelMessage[] = [
  {
    role: "assistant",
    content: [
      {
        type: "tool-call",
        toolCallId: "call-1",
        toolName: "log_meal",
        input: { name: "Pho" },
      },
    ],
  },
  {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: "call-1",
        toolName: "log_meal",
        output: { type: "json", value: { saved: true } },
      },
    ],
  },
  { role: "assistant", content: "Logged the pho." },
];

function messagesOf(json: string | undefined): ModelMessage[] {
  return JSON.parse(json ?? "[]") as ModelMessage[];
}

describe("mapCoachMessage", () => {
  it("replays valid tool_parts as the stored message list", () => {
    const mapped = mapCoachMessage(
      row("a1", "assistant", 1, {
        content: "Logged the pho.",
        tool_parts: JSON.stringify(toolTurn),
      }),
    );
    expect(messagesOf(mapped.message.messages)).toEqual(toolTurn);
    expect(mapped.message).toMatchObject({
      legacyId: "a1",
      createdAt: base + 60_000,
    });
    expect(mapped.clipped).toBe(false);
  });

  it("keeps a stopped reply as plain text even with tool_parts", () => {
    const mapped = mapCoachMessage(
      row("a1", "assistant", 1, {
        status: "stopped",
        content: "Partial answer",
        tool_parts: JSON.stringify(toolTurn),
      }),
    );
    expect(messagesOf(mapped.message.messages)).toEqual([
      { role: "assistant", content: "Partial answer" },
    ]);
  });

  it("falls back to plain text when tool_parts is not a message list", () => {
    const mapped = mapCoachMessage(
      row("a1", "assistant", 1, { tool_parts: "{not json" }),
    );
    expect(messagesOf(mapped.message.messages)).toEqual([
      { role: "assistant", content: "assistant a1" },
    ]);
    expect(mapped.plainText).toMatch(/not a valid message list/);
  });

  it("maps a user row to one user message", () => {
    const mapped = mapCoachMessage(row("u1", "user", 0));
    expect(messagesOf(mapped.message.messages)).toEqual([
      { role: "user", content: "user u1" },
    ]);
  });

  it("replaces an oversized tool result and tool input with a short note", () => {
    const big = "x".repeat(CHAT_TOOL_VALUE_MAX_BYTES + 10);
    const parts: ModelMessage[] = [
      {
        role: "assistant",
        content: [
          {
            type: "tool-call",
            toolCallId: "call-1",
            toolName: "replace_day",
            input: { notes: big },
          },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "call-1",
            toolName: "replace_day",
            output: { type: "text", value: big },
          },
        ],
      },
      { role: "assistant", content: "Done." },
    ];
    const mapped = mapCoachMessage(
      row("a1", "assistant", 1, { tool_parts: JSON.stringify(parts) }),
    );
    const [call, result, answer] = messagesOf(mapped.message.messages);
    const callPart = (call.content as { input: { omitted: string } }[])[0];
    const resultPart = (
      result.content as { toolCallId: string; output: { value: string } }[]
    )[0];
    expect(callPart.input.omitted).toMatch(/Tool input left out/);
    expect(resultPart.toolCallId).toBe("call-1");
    expect(resultPart.output.value).toMatch(/Tool result left out/);
    expect(answer).toEqual({ role: "assistant", content: "Done." });
    expect(mapped.clipped).toBe(true);
    expect(byteSize(mapped.message)).toBeLessThan(CHAT_REPLY_MAX_BYTES);
  });

  it("falls back to plain text when the replay stays over the reply limit", () => {
    const chunk = "y".repeat(CHAT_TOOL_VALUE_MAX_BYTES - 100);
    const many: ModelMessage[] = Array.from({ length: 20 }, (_, i) => ({
      role: "assistant",
      content: [{ type: "text", text: `${i}${chunk}` }],
    }));
    const mapped = mapCoachMessage(
      row("a1", "assistant", 1, {
        content: "Short answer",
        tool_parts: JSON.stringify(many),
      }),
    );
    expect(messagesOf(mapped.message.messages)).toEqual([
      { role: "assistant", content: "Short answer" },
    ]);
    expect(mapped.plainText).toMatch(/the limit is/);
  });

  it("truncates oversized text with a note", () => {
    const content = "é".repeat(CHAT_TEXT_MAX_BYTES);
    const mapped = mapCoachMessage(row("u1", "user", 0, { content }));
    const [message] = messagesOf(mapped.message.messages);
    const text = message.content as string;
    expect(text.endsWith(CLIPPED_NOTE)).toBe(true);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(
      CHAT_TEXT_MAX_BYTES,
    );
    expect(mapped.clipped).toBe(true);
  });
});

describe("clipText", () => {
  it("leaves short text alone and never splits a character", () => {
    expect(clipText("hola")).toBe("hola");
    const clipped = clipText("😀".repeat(100), 60 + CLIPPED_NOTE.length);
    expect(clipped.endsWith(CLIPPED_NOTE)).toBe(true);
    expect(clipped.replace(CLIPPED_NOTE, "")).toBe("😀".repeat(15));
  });
});

describe("mapCoachHistory", () => {
  it("groups rows oldest first into exchanges and skips what is not history", () => {
    const history = mapCoachHistory([
      row("a2", "assistant", 3),
      row("u2", "user", 2),
      row("u1", "user", 0),
      row("a1", "assistant", 1, { tool_parts: JSON.stringify(toolTurn) }),
      row("u3", "user", 4, { generated: false }),
      row("a3", "assistant", 5, { generated: false }),
      row("u4", "user", 6, { status: "streaming" }),
      row("a4", "assistant", 7, { status: "streaming" }),
      row("u5", "user", 8, { content: "   " }),
      row("a5", "assistant", 9),
      row("a6", "assistant", 10, { status: "stopped", content: "Cut off" }),
      row("u7", "user", 11),
    ]);
    expect(history.legacyIds).toEqual([
      "u1",
      "a1",
      "u2",
      "a2",
      "a5",
      "a6",
      "u7",
    ]);
    expect(history.ignored).toEqual({
      notGenerated: 2,
      streaming: 2,
      empty: 1,
    });
    expect(
      history.exchanges.map((exchange) => [
        exchange.prompt?.legacyId,
        exchange.reply?.legacyId,
      ]),
    ).toEqual([
      ["u1", "a1"],
      ["u2", "a2"],
      [undefined, "a5"],
      [undefined, "a6"],
      ["u7", undefined],
    ]);
    expect(messagesOf(history.exchanges[0].reply?.messages)).toEqual(toolTurn);
    expect(messagesOf(history.exchanges[3].reply?.messages)).toEqual([
      { role: "assistant", content: "Cut off" },
    ]);
    expect(history.exchanges.map(exchangeKey)).toEqual([
      "u1",
      "u2",
      "a5",
      "a6",
      "u7",
    ]);
  });

  it("orders rows with the same created_at by id", () => {
    const history = mapCoachHistory([
      row("b", "assistant", 0),
      row("a", "user", 0),
    ]);
    expect(history.exchanges).toHaveLength(1);
    expect(history.exchanges[0].prompt?.legacyId).toBe("a");
    expect(history.exchanges[0].reply?.legacyId).toBe("b");
  });

  it("batches exchanges under the call limit", () => {
    const rows = Array.from({ length: 120 }, (_, i) =>
      row(`r${String(i).padStart(3, "0")}`, i % 2 ? "assistant" : "user", i, {
        content: "z".repeat(20_000),
      }),
    );
    const { exchanges } = mapCoachHistory(rows);
    const { batches, rejected } = toBatches(exchanges, exchangeKey, {
      maxRows: CHAT_BATCH_MAX_EXCHANGES,
    });
    expect(rejected).toEqual([]);
    expect(batches.flat()).toHaveLength(60);
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(CHAT_BATCH_MAX_EXCHANGES);
      expect(byteSize(batch)).toBeLessThan(CALL_MAX_BYTES);
    }
  });
});
