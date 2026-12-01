import "server-only";

import { and, eq, gt, gte, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";

import { answerOf, parseToolParts, serializeToolParts, withFinalAnswer } from "@/lib/ai/historyParts";
import { COACH_KEY_PREFIX, coachRunKeyPrefix, runIdOfKey, UNDO_KEY_PREFIX, undoKey } from "@/lib/coachWriteKeys";
import { db, schema } from "@/lib/db";
import { runLedgered } from "@/lib/ledger/runLedgered";
import { cascadeChildTables, planUndo, UNDONE_NOTE, type RecordedChange, type UndoStep } from "@/lib/writeUndo";

const { write_ledger, write_changes, coach_messages } = schema;

export type UndoResult = { ok: true; content: string } | { ok: false; reason: "nothing" | "changed" | "unsupported" | "done" };

type Executor = Parameters<Parameters<typeof db.transaction>[0]>[0];

function startsWith(prefix: string) {
  return sql`starts_with(${write_ledger.idempotency_key}, ${prefix})`;
}

export async function undoableMessageIds(userId: string, messageIds: string[], since: Date): Promise<Set<string>> {
  if (!messageIds.length) return new Set();
  const rows = await db
    .select({ key: write_ledger.idempotency_key })
    .from(write_ledger)
    .where(
      and(
        eq(write_ledger.user_id, userId),
        isNotNull(write_ledger.completed_at),
        gte(write_ledger.created_at, since),
        or(startsWith(COACH_KEY_PREFIX), startsWith(UNDO_KEY_PREFIX)),
      ),
    );
  const keys = new Set(rows.map((row) => row.key));
  const written = new Set(rows.map((row) => runIdOfKey(row.key)));
  return new Set(messageIds.filter((id) => written.has(id) && !keys.has(undoKey(id))));
}

async function messageChanges(userId: string, messageId: string) {
  const ledgers = await db
    .select({ id: write_ledger.id })
    .from(write_ledger)
    .where(
      and(
        eq(write_ledger.user_id, userId),
        eq(write_ledger.source, "coach"),
        isNotNull(write_ledger.completed_at),
        startsWith(coachRunKeyPrefix(messageId)),
      ),
    );
  const ledgerIds = ledgers.map((row) => row.id);
  if (!ledgerIds.length) return { changes: [], later: [] };
  const changes = (await db
    .select()
    .from(write_changes)
    .where(and(eq(write_changes.user_id, userId), inArray(write_changes.ledger_id, ledgerIds)))) as RecordedChange[];
  if (!changes.length) return { changes, later: [] };
  const firstId = Math.min(...changes.map((change) => change.id));
  const rowIds = [...new Set(changes.flatMap((change) => (change.row_id ? [change.row_id] : [])))];
  const childTables = cascadeChildTables(changes);
  const related = childTables.length
    ? or(inArray(write_changes.row_id, rowIds), inArray(write_changes.table_name, childTables))
    : inArray(write_changes.row_id, rowIds);
  const later = (await db
    .select()
    .from(write_changes)
    .where(
      and(
        eq(write_changes.user_id, userId),
        gt(write_changes.id, firstId),
        related,
        or(isNull(write_changes.ledger_id), notInArray(write_changes.ledger_id, ledgerIds)),
      ),
    )) as RecordedChange[];
  return { changes, later };
}

function columnList(columns: string[]) {
  return sql.join(
    columns.map((column) => sql.identifier(column)),
    sql`, `,
  );
}

async function applyStep(tx: Executor, userId: string, step: UndoStep) {
  const table = sql.identifier(step.table);
  if (step.kind === "delete") {
    await tx.execute(
      sql`delete from ${table} where ${sql.identifier(step.keyColumn)} = ${step.key} and user_id = ${userId}`,
    );
    return;
  }
  const json = JSON.stringify(step.row);
  if (step.kind === "restore") {
    const columns = Object.keys(step.row).filter((column) => column !== step.keyColumn);
    await tx.execute(
      sql`update ${table} set (${columnList(columns)}) = (select ${columnList(columns)} from jsonb_populate_record(null::${table}, ${json}::jsonb)) where ${sql.identifier(step.keyColumn)} = ${step.key} and user_id = ${userId}`,
    );
    return;
  }
  const columns = Object.keys(step.row);
  await tx.execute(
    sql`insert into ${table} (${columnList(columns)}) select ${columnList(columns)} from jsonb_populate_record(null::${table}, ${json}::jsonb) where (${json}::jsonb ->> 'user_id') = ${userId}`,
  );
}

function undoneToolParts(raw: string | null): string | null {
  const parts = parseToolParts(raw);
  if (!parts) return raw;
  return serializeToolParts(withFinalAnswer(parts, [answerOf(parts), UNDONE_NOTE].filter(Boolean).join("\n\n")));
}

export async function undoCoachMessage(userId: string, messageId: string): Promise<UndoResult> {
  const [message] = await db
    .select({
      content: coach_messages.content,
      created_at: coach_messages.created_at,
      tool_parts: coach_messages.tool_parts,
    })
    .from(coach_messages)
    .where(and(eq(coach_messages.id, messageId), eq(coach_messages.user_id, userId)))
    .limit(1);
  if (!message) return { ok: false, reason: "nothing" };
  if (!(await undoableMessageIds(userId, [messageId], message.created_at)).has(messageId)) {
    const done = await db
      .select({ id: write_ledger.id })
      .from(write_ledger)
      .where(and(eq(write_ledger.user_id, userId), eq(write_ledger.idempotency_key, undoKey(messageId))))
      .limit(1);
    return { ok: false, reason: done.length ? "done" : "nothing" };
  }
  const { changes, later } = await messageChanges(userId, messageId);
  const plan = planUndo(changes, later);
  if (!plan.ok) return plan;
  const outcome = await runLedgered(
    { userId, source: "app", tool: "undo", input: { message_id: messageId }, idempotencyKey: undoKey(messageId) },
    () =>
      db.transaction(async (tx) => {
        for (const step of plan.steps) await applyStep(tx, userId, step);
        await tx
          .update(coach_messages)
          .set({ content: `${message.content}\n\n${UNDONE_NOTE}`, tool_parts: undoneToolParts(message.tool_parts) })
          .where(and(eq(coach_messages.id, messageId), eq(coach_messages.user_id, userId)));
        return { undone: true };
      }),
  );
  return outcome.replayed ? { ok: false, reason: "done" } : { ok: true, content: `${message.content}\n\n${UNDONE_NOTE}` };
}
