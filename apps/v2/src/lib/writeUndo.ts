import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";

import * as schema from "@/lib/db/schema";

export const UNDOABLE_TABLES: ReadonlySet<string> = new Set([
  "profiles",
  "days",
  "meals",
  "workouts",
  "workout_exercises",
  "workout_sets",
  "routine_slots",
  "routine_exercises",
  "routine_versions",
  "plans",
  "body_scans",
  "body_measurements",
  "fatigue_logs",
  "user_rules",
  "memory_files",
  "catalog_aliases",
  "health_events",
  "pending_items",
]);

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/u;

export interface CascadeLink {
  parent: string;
  child: string;
  column: string;
}

export function cascadeLinksOf(tables: readonly PgTable[]): CascadeLink[] {
  return tables.flatMap((table) => {
    const { name, foreignKeys } = getTableConfig(table);
    return foreignKeys.flatMap((foreignKey) => {
      if (foreignKey.onDelete !== "cascade") return [];
      const { columns, foreignTable } = foreignKey.reference();
      const parent = getTableConfig(foreignTable).name;
      if (!UNDOABLE_TABLES.has(parent) || columns.length !== 1) return [];
      return [{ parent, child: name, column: columns[0].name }];
    });
  });
}

export const CASCADE_LINKS: readonly CascadeLink[] = cascadeLinksOf(
  Object.values(schema as Record<string, unknown>).flatMap((value) => (is(value, PgTable) ? [value] : [])),
);

export function cascadeChildTables(changes: readonly { table_name: string; op: string }[], links = CASCADE_LINKS): string[] {
  const parents = new Set(changes.filter((change) => change.op === "insert").map((change) => change.table_name));
  return [...new Set(links.filter((link) => parents.has(link.parent)).map((link) => link.child))];
}

export interface RecordedChange {
  id: number;
  table_name: string;
  op: string;
  row_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export type UndoStep =
  | { kind: "delete"; table: string; keyColumn: string; key: string }
  | { kind: "restore"; table: string; keyColumn: string; key: string; row: Record<string, unknown> }
  | { kind: "reinsert"; table: string; row: Record<string, unknown> };

export type UndoPlan = { ok: true; steps: UndoStep[] } | { ok: false; reason: "nothing" | "changed" | "unsupported" };

function keyColumnOf(row: Record<string, unknown>): string {
  return "id" in row ? "id" : "user_id";
}

function stepFor(change: RecordedChange): UndoStep | null {
  const table = change.table_name;
  if (!UNDOABLE_TABLES.has(table) || !change.row_id) return null;
  if (change.op === "insert" && change.after) {
    return { kind: "delete", table, keyColumn: keyColumnOf(change.after), key: change.row_id };
  }
  if (change.op === "update" && change.before) {
    const row = change.before;
    if (!Object.keys(row).every((column) => IDENTIFIER.test(column))) return null;
    return { kind: "restore", table, keyColumn: keyColumnOf(row), key: change.row_id, row };
  }
  if (change.op === "delete" && change.before) {
    const row = change.before;
    if (!Object.keys(row).every((column) => IDENTIFIER.test(column))) return null;
    return { kind: "reinsert", table, row };
  }
  return null;
}

function addsChildOf(change: RecordedChange, removed: ReadonlySet<string>, links: readonly CascadeLink[]): boolean {
  const row = change.after;
  if (!row) return false;
  return links.some((link) => {
    if (link.child !== change.table_name) return false;
    const parentKey = row[link.column];
    return parentKey !== null && parentKey !== undefined && removed.has(`${link.parent}:${String(parentKey)}`);
  });
}

export function planUndo(
  changes: readonly RecordedChange[],
  later: readonly RecordedChange[],
  links: readonly CascadeLink[] = CASCADE_LINKS,
): UndoPlan {
  if (!changes.length) return { ok: false, reason: "nothing" };
  const touched = new Set(changes.map((change) => `${change.table_name}:${change.row_id}`));
  const removed = new Set(
    changes.filter((change) => change.op === "insert").map((change) => `${change.table_name}:${change.row_id}`),
  );
  if (
    later.some(
      (change) => touched.has(`${change.table_name}:${change.row_id}`) || addsChildOf(change, removed, links),
    )
  ) {
    return { ok: false, reason: "changed" };
  }
  const steps = [...changes].sort((a, b) => b.id - a.id).map(stepFor);
  if (steps.some((step) => step === null)) return { ok: false, reason: "unsupported" };
  return { ok: true, steps: steps as UndoStep[] };
}

export const UNDO_FAILURES: Record<"nothing" | "changed" | "unsupported" | "done", string> = {
  nothing: "There is nothing to undo in this message.",
  changed: "This can no longer be undone: the data changed after it was saved.",
  unsupported: "This change cannot be undone from here.",
  done: "This message was already undone.",
};

export const UNDONE_NOTE = "Undone by the user: nothing above is saved anymore.";
