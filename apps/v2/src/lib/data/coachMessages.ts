import "server-only";

import type { ModelMessage } from "ai";
import { and, count, desc, eq, gte, inArray, lt } from "drizzle-orm";

import type { DaySummary } from "@/lib/ai/coach";
import { parseToolParts, serializeToolParts } from "@/lib/ai/historyParts";
import { parseLearned, serializeLearned } from "@/lib/coachLearned";
import { COACH_HISTORY_MESSAGE_LIMIT } from "@/lib/constants";
import { db, schema } from "@/lib/db";
import { undoableMessageIds } from "@/lib/data/writeUndo";
import { newId } from "@/lib/utils";

const { coach_messages } = schema;

export const HISTORY_TURNS = 12;

export type CoachMessageStatus = "done" | "stopped" | "streaming";

export interface CoachMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  generated: boolean;
  status: CoachMessageStatus;
  created_at: Date;
  daySummary?: DaySummary;
  learned?: string[];
  undoable?: boolean;
  toolParts?: ModelMessage[];
}

export interface ExchangeRef {
  userId: string;
  ids: string[];
  assistantId: string;
  pendingStatus: "streaming" | "stopped";
  askedAt: Date;
}

function toRole(value: string): "user" | "assistant" {
  return value === "user" ? "user" : "assistant";
}

function toStatus(value: string): CoachMessageStatus {
  if (value === "stopped" || value === "streaming") return value;
  return "done";
}

function parseDaySummary(raw: string | null): DaySummary | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as DaySummary;
  } catch {
    return undefined;
  }
}

export async function getConversation(
  userId: string,
  limit = HISTORY_TURNS,
): Promise<CoachMessage[]> {
  const rows = await db
    .select()
    .from(coach_messages)
    .where(
      and(
        eq(coach_messages.user_id, userId),
        eq(coach_messages.generated, true),
      ),
    )
    .orderBy(desc(coach_messages.created_at), desc(coach_messages.id))
    .limit(limit);

  return rows
    .map((row) => ({
      id: row.id,
      role: toRole(row.role),
      content: row.content,
      generated: row.generated,
      status: toStatus(row.status),
      created_at: row.created_at,
      toolParts: parseToolParts(row.tool_parts),
    }))
    .reverse();
}

export async function getFullConversation(
  userId: string,
): Promise<CoachMessage[]> {
  const window = (
    await db
      .select()
      .from(coach_messages)
      .where(eq(coach_messages.user_id, userId))
      .orderBy(desc(coach_messages.created_at), desc(coach_messages.id))
      .limit(COACH_HISTORY_MESSAGE_LIMIT + 1)
  ).reverse();

  const keepsLeadingQuestion =
    window.length > COACH_HISTORY_MESSAGE_LIMIT &&
    window[0].role === "user" &&
    window[1]?.role === "assistant";
  const rows = keepsLeadingQuestion
    ? window
    : window.slice(-COACH_HISTORY_MESSAGE_LIMIT);

  const undoable = rows.length
    ? await undoableMessageIds(
        userId,
        rows.filter((row) => row.role === "assistant").map((row) => row.id),
        rows[0].created_at,
      )
    : new Set<string>();
  return rows.map((row) => ({
    id: row.id,
    role: toRole(row.role),
    content: row.content,
    generated: row.generated,
    status: toStatus(row.status),
    created_at: row.created_at,
    daySummary: parseDaySummary(row.day_summary),
    learned: parseLearned(row.learned),
    undoable: undoable.has(row.id),
  }));
}

export async function appendExchange(
  userId: string,
  question: string | null,
  answer: string,
  generated: boolean,
  daySummary?: DaySummary,
): Promise<void> {
  const now = Date.now();
  const rows = [
    ...(question
      ? [
          {
            id: newId(),
            user_id: userId,
            role: "user",
            content: question,
            generated,
            day_summary: null,
            created_at: new Date(now),
          },
        ]
      : []),
    {
      id: newId(),
      user_id: userId,
      role: "assistant",
      content: answer,
      generated,
      day_summary: daySummary ? JSON.stringify(daySummary) : null,
      created_at: new Date(now + 1),
    },
  ];
  await db.insert(coach_messages).values(rows);
}

export async function beginExchange(
  userId: string,
  question: string | null,
  placeholder: string,
  status: "streaming" | "stopped" = "streaming",
  askedAt?: Date | null,
): Promise<ExchangeRef> {
  const now = Date.now();
  const questionAt =
    askedAt && askedAt.getTime() < now ? askedAt : new Date(now);
  const assistantId = newId();
  const questionId = question ? newId() : null;
  const rows = [
    ...(question && questionId
      ? [
          {
            id: questionId,
            user_id: userId,
            role: "user",
            content: question,
            generated: false,
            status,
            day_summary: null,
            created_at: questionAt,
          },
        ]
      : []),
    {
      id: assistantId,
      user_id: userId,
      role: "assistant",
      content: placeholder,
      generated: false,
      status,
      day_summary: null,
      created_at: new Date(questionAt.getTime() + 1),
    },
  ];
  await db.insert(coach_messages).values(rows);
  return {
    userId,
    ids: [...(questionId ? [questionId] : []), assistantId],
    assistantId,
    pendingStatus: status,
    askedAt: questionAt,
  };
}

export interface FinishOptions {
  generated: boolean;
  daySummary?: DaySummary;
  force?: boolean;
  learned?: string[];
  toolParts?: ModelMessage[];
}

export async function finishExchange(
  ref: ExchangeRef,
  answer: string,
  { generated, daySummary, force = false, learned, toolParts }: FinishOptions,
): Promise<boolean> {
  let finalized = false;
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(coach_messages)
      .set({ generated, status: "done" })
      .where(
        and(
          inArray(coach_messages.id, ref.ids),
          eq(coach_messages.user_id, ref.userId),
          ...(force ? [] : [eq(coach_messages.status, ref.pendingStatus)]),
        ),
      )
      .returning({ id: coach_messages.id });
    finalized = updated.length > 0;
    if (!finalized) return;
    await tx
      .update(coach_messages)
      .set({
        content: answer,
        day_summary: daySummary ? JSON.stringify(daySummary) : null,
        ...(learned?.length ? { learned: serializeLearned(learned) } : {}),
        tool_parts: serializeToolParts(toolParts),
      })
      .where(
        and(
          eq(coach_messages.id, ref.assistantId),
          eq(coach_messages.user_id, ref.userId),
        ),
      );
  });
  return finalized;
}

export async function updateExchangeContent(
  ref: ExchangeRef,
  content: string,
  learned?: string[],
  toolParts?: ModelMessage[],
): Promise<void> {
  await db
    .update(coach_messages)
    .set({
      content,
      ...(learned?.length ? { learned: serializeLearned(learned) } : {}),
      ...(toolParts ? { tool_parts: serializeToolParts(toolParts) } : {}),
    })
    .where(
      and(
        eq(coach_messages.id, ref.assistantId),
        eq(coach_messages.user_id, ref.userId),
      ),
    );
}

export async function stopExchange(
  userId: string,
  ids: string[],
): Promise<boolean> {
  if (!ids.length) return false;
  const updated = await db
    .update(coach_messages)
    .set({ status: "stopped" })
    .where(
      and(
        inArray(coach_messages.id, ids),
        eq(coach_messages.user_id, userId),
        eq(coach_messages.status, "streaming"),
      ),
    )
    .returning({ id: coach_messages.id });
  return updated.length > 0;
}

export async function getExchangeStatus(
  ref: ExchangeRef,
): Promise<CoachMessageStatus | null> {
  const [row] = await db
    .select({ status: coach_messages.status })
    .from(coach_messages)
    .where(
      and(
        eq(coach_messages.id, ref.assistantId),
        eq(coach_messages.user_id, ref.userId),
      ),
    )
    .limit(1);
  return row ? toStatus(row.status) : null;
}

export async function getMessage(
  userId: string,
  id: string,
): Promise<CoachMessage | null> {
  const [row] = await db
    .select()
    .from(coach_messages)
    .where(and(eq(coach_messages.id, id), eq(coach_messages.user_id, userId)))
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    role: toRole(row.role),
    content: row.content,
    generated: row.generated,
    status: toStatus(row.status),
    created_at: row.created_at,
    daySummary: parseDaySummary(row.day_summary),
    learned: parseLearned(row.learned),
  };
}

export async function expireStaleMessage(
  userId: string,
  id: string,
  maxAgeMs: number,
): Promise<void> {
  await db
    .update(coach_messages)
    .set({ status: "stopped" })
    .where(
      and(
        eq(coach_messages.id, id),
        eq(coach_messages.user_id, userId),
        eq(coach_messages.status, "streaming"),
        lt(coach_messages.created_at, new Date(Date.now() - maxAgeMs)),
      ),
    );
}

export async function discardExchange(ref: ExchangeRef): Promise<void> {
  await db
    .delete(coach_messages)
    .where(
      and(
        inArray(coach_messages.id, ref.ids),
        eq(coach_messages.user_id, ref.userId),
      ),
    );
}

export async function clearConversation(userId: string): Promise<void> {
  await db.delete(coach_messages).where(eq(coach_messages.user_id, userId));
}

export async function recentTurnCount(
  userId: string,
  windowMs: number,
): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(coach_messages)
    .where(
      and(
        eq(coach_messages.user_id, userId),
        eq(coach_messages.role, "assistant"),
        gte(coach_messages.created_at, new Date(Date.now() - windowMs)),
      ),
    );
  return row?.value ?? 0;
}
