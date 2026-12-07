import type { Doc, Id } from "../_generated/dataModel";
import { DERIVED_FIELDS } from "./counters";
import {
  isAuditedTable,
  sameSnapshot,
  snapshotOf,
  type AuditedTable,
  type Snapshot,
} from "./history";
import { tableWriter } from "./tableWriter";
import { softDelete } from "./tombstones";
import type { UserMutationCtx } from "./writeContext";

export type UndoFailure = "nothing" | "changed" | "unsupported" | "legacy";

export type UndoStep =
  | { kind: "tombstone"; table: AuditedTable; docId: string }
  | { kind: "restore"; table: AuditedTable; docId: string; snapshot: Snapshot };

export type UndoPlan =
  { ok: true; steps: UndoStep[] } | { ok: false; reason: UndoFailure };

export type UndoResult =
  { ok: true; undone: number } | { ok: false; reason: UndoFailure };

export type RecordedChange = Pick<
  Doc<"writeChanges">,
  | "source"
  | "table"
  | "op"
  | "docId"
  | "before"
  | "after"
  | "createdAt"
  | "_creationTime"
>;

function docKey(change: Pick<RecordedChange, "table" | "docId">): string {
  return `${change.table}:${change.docId}`;
}

function byTime(a: RecordedChange, b: RecordedChange): number {
  return a.createdAt - b.createdAt || a._creationTime - b._creationTime;
}

function groupByDoc(changes: readonly RecordedChange[]): RecordedChange[][] {
  const groups = new Map<string, RecordedChange[]>();
  for (const change of [...changes].sort(byTime)) {
    const group = groups.get(docKey(change)) ?? [];
    group.push(change);
    groups.set(docKey(change), group);
  }
  return [...groups.values()];
}

const derived: ReadonlySet<string> = new Set(DERIVED_FIELDS);

function stored(snapshot: unknown): Snapshot | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  return Object.fromEntries(
    Object.entries(snapshot).filter(([field]) => !derived.has(field)),
  );
}

function derivedOf(snapshot: Snapshot | null): Snapshot {
  if (!snapshot) return {};
  return Object.fromEntries(
    Object.entries(snapshot).filter(([field]) => derived.has(field)),
  );
}

function stepFor(
  group: RecordedChange[],
  current: Snapshot | null,
): UndoStep | UndoFailure | null {
  const first = group[0];
  const last = group[group.length - 1];
  const table = first.table;
  if (!isAuditedTable(table) || first.op === "delete" || last.op === "delete")
    return "unsupported";
  if (!sameSnapshot(stored(current), stored(last.after))) return "changed";
  if (first.op === "insert") {
    return current?.deletedAt === undefined
      ? { kind: "tombstone", table, docId: first.docId }
      : null;
  }
  return {
    kind: "restore",
    table,
    docId: first.docId,
    snapshot: { ...(stored(first.before) ?? {}), ...derivedOf(current) },
  };
}

export function planUndo(
  changes: readonly RecordedChange[],
  current: ReadonlyMap<string, Snapshot | null>,
): UndoPlan {
  if (!changes.length) return { ok: false, reason: "nothing" };
  if (changes.some((change) => change.source === "legacy"))
    return { ok: false, reason: "legacy" };
  const steps: UndoStep[] = [];
  for (const group of groupByDoc(changes)) {
    const step = stepFor(group, current.get(docKey(group[0])) ?? null);
    if (typeof step === "string") return { ok: false, reason: step };
    if (step) steps.push(step);
  }
  return { ok: true, steps };
}

async function currentSnapshots(
  ctx: UserMutationCtx,
  changes: readonly RecordedChange[],
): Promise<Map<string, Snapshot | null>> {
  const writer = tableWriter(ctx.db);
  const current = new Map<string, Snapshot | null>();
  for (const change of changes) {
    const key = docKey(change);
    if (
      current.has(key) ||
      change.source === "legacy" ||
      !isAuditedTable(change.table)
    )
      continue;
    const id = writer.normalizeId(change.table, change.docId);
    current.set(
      key,
      id ? (snapshotOf(await writer.get(change.table, id)) ?? null) : null,
    );
  }
  return current;
}

export async function changesOfReceipts(
  ctx: UserMutationCtx,
  receiptIds: readonly Id<"writeReceipts">[],
): Promise<Doc<"writeChanges">[]> {
  const batches = await Promise.all(
    receiptIds.map((receiptId) =>
      ctx.db
        .query("writeChanges")
        .withIndex("by_receipt", (q) => q.eq("receiptId", receiptId))
        .collect(),
    ),
  );
  return batches.flat().filter((change) => change.userId === ctx.user._id);
}

export async function undoChanges(
  ctx: UserMutationCtx,
  changes: readonly RecordedChange[],
): Promise<UndoResult> {
  const plan = planUndo(changes, await currentSnapshots(ctx, changes));
  if (!plan.ok) return plan;
  const writer = tableWriter(ctx.db);
  for (const step of plan.steps) {
    if (step.kind === "tombstone")
      await softDelete(ctx, step.table, step.docId);
    else await writer.replace(step.table, step.docId, step.snapshot);
  }
  return { ok: true, undone: plan.steps.length };
}
