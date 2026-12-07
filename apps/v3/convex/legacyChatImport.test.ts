import {
  listMessages,
  listUIMessages,
  saveMessage,
  type MessageDoc,
} from "@convex-dev/agent";
import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { mapCoachHistory } from "../scripts/legacyImport/chatMappers";
import type { CoachMessageRow } from "../scripts/legacyImport/rows";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { currentThreadId, ensureThreadId } from "./model/coachThreads";
import {
  BLOCKED_BY_NEWER,
  LEGACY_CHAT_NAMESPACE,
  legacyMetadataOf,
} from "./model/legacyChat";
import { setup, type Harness } from "./testing/harness.fixture";

const base = Date.parse("2026-10-01T07:00:00.000Z");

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
        input: { name: "Pho", proteinG: 30 },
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
        output: { type: "json", value: { saved: true, mealId: "m1" } },
      },
    ],
  },
  { role: "assistant", content: "Logged the pho: 30 g protein." },
];

const legacyRows = [
  row("u1", "user", 0, { content: "Log a pho" }),
  row("a1", "assistant", 1, {
    content: "Logged the pho: 30 g protein.",
    tool_parts: JSON.stringify(toolTurn),
  }),
  row("u2", "user", 10, { content: "How am I doing?" }),
  row("a2", "assistant", 11, { status: "stopped", content: "You are on" }),
  row("u3", "user", 20, { generated: false }),
  row("a3", "assistant", 21, { status: "streaming" }),
  row("a4", "assistant", 30, { content: "Daily summary ready." }),
];

async function importRows(
  h: Harness,
  userId: Id<"users">,
  rows: readonly CoachMessageRow[],
) {
  return h.t.mutation(internal.legacyImport.importChatHistory, {
    userId,
    rows: mapCoachHistory(rows).exchanges,
  });
}

async function threadMessages(
  h: Harness,
  userId: Id<"users">,
): Promise<MessageDoc[]> {
  return h.t.run(async (ctx) => {
    const threadId = await currentThreadId(ctx, userId);
    if (!threadId) return [];
    const result = await listMessages(ctx, components.agent, {
      threadId,
      paginationOpts: { numItems: 100, cursor: null },
    });
    return [...result.page].reverse();
  });
}

function summary(docs: MessageDoc[]) {
  return docs.map((doc) => ({
    order: doc.order,
    stepOrder: doc.stepOrder,
    role: doc.message?.role,
    legacyId: legacyMetadataOf(doc)?.legacyId,
  }));
}

describe("legacy coach chat import", () => {
  it("imports the generated history oldest first with tool calls paired", async () => {
    const h = await setup();
    const report = await importRows(h, h.userAId, legacyRows);
    expect(report).toEqual({ inserted: 5, unchanged: 0, skipped: [] });

    const docs = await threadMessages(h, h.userAId);
    expect(summary(docs)).toEqual([
      { order: 0, stepOrder: 0, role: "user", legacyId: "u1" },
      { order: 0, stepOrder: 1, role: "assistant", legacyId: "a1" },
      { order: 0, stepOrder: 2, role: "tool", legacyId: "a1" },
      { order: 0, stepOrder: 3, role: "assistant", legacyId: "a1" },
      { order: 1, stepOrder: 0, role: "user", legacyId: "u2" },
      { order: 1, stepOrder: 1, role: "assistant", legacyId: "a2" },
      { order: 2, stepOrder: 0, role: "assistant", legacyId: "a4" },
    ]);
    expect(docs.every((doc) => doc.status === "success")).toBe(true);
    expect(docs[0].providerMetadata?.[LEGACY_CHAT_NAMESPACE]).toEqual({
      legacyId: "u1",
      createdAt: base,
    });
    expect(legacyMetadataOf(docs[6])?.createdAt).toBe(base + 30 * 60_000);
    expect(docs[5].message).toEqual({
      role: "assistant",
      content: "You are on",
    });

    const ui = await h.t.run(async (ctx) => {
      const threadId = await currentThreadId(ctx, h.userAId);
      return listUIMessages(ctx, components.agent, {
        threadId: threadId!,
        paginationOpts: { numItems: 100, cursor: null },
      });
    });
    const turns = [...ui.page].sort(
      (a, b) => a.order - b.order || a.stepOrder - b.stepOrder,
    );
    expect(turns.map((message) => [message.role, message.text])).toEqual([
      ["user", "Log a pho"],
      ["assistant", "Logged the pho: 30 g protein."],
      ["user", "How am I doing?"],
      ["assistant", "You are on"],
      ["assistant", "Daily summary ready."],
    ]);
    const toolPart = turns[1].parts.find(
      (part) => part.type === "tool-log_meal",
    );
    expect(toolPart).toMatchObject({
      toolCallId: "call-1",
      state: "output-available",
      input: { name: "Pho", proteinG: 30 },
      output: { saved: true, mealId: "m1" },
    });
  });

  it("does not duplicate messages when the import runs again", async () => {
    const h = await setup();
    await importRows(h, h.userAId, legacyRows);
    const before = await threadMessages(h, h.userAId);
    const again = await importRows(h, h.userAId, legacyRows);
    expect(again).toEqual({ inserted: 0, unchanged: 5, skipped: [] });
    const after = await threadMessages(h, h.userAId);
    expect(after.map((doc) => doc._id)).toEqual(before.map((doc) => doc._id));
    const page = await h.t.query(internal.legacyImport.chatLegacyIdsPage, {
      userId: h.userAId,
      paginationOpts: { numItems: 100, cursor: null },
    });
    expect(new Set(page.page)).toEqual(
      new Set(mapCoachHistory(legacyRows).legacyIds),
    );
    const empty = await h.t.query(internal.legacyImport.chatLegacyIdsPage, {
      userId: h.userBId,
      paginationOpts: { numItems: 100, cursor: null },
    });
    expect(empty).toEqual({ page: [], isDone: true, continueCursor: "" });
  });

  it("continues in order across batches and finishes a half imported exchange", async () => {
    const h = await setup();
    const { exchanges } = mapCoachHistory(legacyRows);
    await h.t.mutation(internal.legacyImport.importChatHistory, {
      userId: h.userAId,
      rows: [{ prompt: exchanges[0].prompt }],
    });
    const report = await h.t.mutation(internal.legacyImport.importChatHistory, {
      userId: h.userAId,
      rows: exchanges,
    });
    expect(report).toEqual({ inserted: 4, unchanged: 1, skipped: [] });
    expect(
      summary(await threadMessages(h, h.userAId)).map((doc) => doc.legacyId),
    ).toEqual(["u1", "a1", "a1", "a1", "u2", "a2", "a4"]);
  });

  it("leaves another user's thread untouched", async () => {
    const h = await setup();
    const threadB = await h.t.run(async (ctx) => {
      const threadId = await ensureThreadId(ctx, h.userBId);
      await saveMessage(ctx, components.agent, {
        threadId,
        userId: h.userBId,
        prompt: "B's own question",
      });
      return threadId;
    });
    await importRows(h, h.userAId, legacyRows);
    const threadA = await h.t.run((ctx) => currentThreadId(ctx, h.userAId));
    expect(threadA).not.toBe(threadB);
    const docsB = await threadMessages(h, h.userBId);
    expect(docsB.map((doc) => doc.text)).toEqual(["B's own question"]);
    expect(docsB.every((doc) => legacyMetadataOf(doc) === null)).toBe(true);
  });

  it("refuses to place new history after messages written in v3", async () => {
    const h = await setup();
    await importRows(h, h.userAId, legacyRows.slice(0, 2));
    await h.t.run(async (ctx) => {
      const threadId = await ensureThreadId(ctx, h.userAId);
      await saveMessage(ctx, components.agent, {
        threadId,
        userId: h.userAId,
        prompt: "A new question in v3",
      });
    });
    const report = await importRows(h, h.userAId, legacyRows);
    expect(report.inserted).toBe(0);
    expect(report.unchanged).toBe(2);
    expect(report.skipped).toEqual([
      { key: "u2", reason: BLOCKED_BY_NEWER },
      { key: "a2", reason: BLOCKED_BY_NEWER },
      { key: "a4", reason: BLOCKED_BY_NEWER },
    ]);
    expect(
      summary(await threadMessages(h, h.userAId)).map((doc) => doc.legacyId),
    ).toEqual(["u1", "a1", "a1", "a1", undefined]);
  });

  it("skips an exchange whose messages are not valid JSON and keeps going", async () => {
    const h = await setup();
    const report = await h.t.mutation(internal.legacyImport.importChatHistory, {
      userId: h.userAId,
      rows: [
        {
          prompt: { legacyId: "bad", createdAt: base, messages: "{nope" },
          reply: {
            legacyId: "ok",
            createdAt: base + 1,
            messages: JSON.stringify([
              { role: "assistant", content: "Still here" },
            ]),
          },
        },
      ],
    });
    expect(report.inserted).toBe(1);
    expect(report.skipped.map((skip) => skip.key)).toEqual(["bad"]);
    expect(summary(await threadMessages(h, h.userAId))).toEqual([
      { order: 0, stepOrder: 0, role: "assistant", legacyId: "ok" },
    ]);
  });
});
