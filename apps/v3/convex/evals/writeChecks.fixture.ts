import { shiftDay } from "@/lib/dates";
import { DERIVED_FIELDS } from "../model/counters";
import { expectsMeals } from "./mealChecks.fixture";
import type { ChangeRow } from "./observation.fixture";
import type { GradedTable, TurnExpectation, ValueCheck } from "./types.fixture";

const GRADED_TABLES: ReadonlySet<string> = new Set<GradedTable>([
  "meals",
  "workouts",
  "fatigueLogs",
  "bodyMeasurements",
  "bodyScans",
  "days",
  "userRules",
  "plans",
  "profiles",
  "catalogItems",
  "routineVersions",
  "routineExercises",
  "routineSlots",
]);

const MEMORY_TABLES: ReadonlySet<string> = new Set([
  "memoryFiles",
  "healthEvents",
  "pendingItems",
]);

const SINGLE_ROW_TABLES = ["fatigueLogs", "bodyMeasurements"];

const PROFILE_TARGET_FIELDS: ReadonlySet<string> = new Set([
  "proteinTarget",
  "fatMin",
  "fatMax",
  "fatFloor",
  "carbsGym",
  "carbsRest",
  "caloriesTarget",
  "caloriesRest",
  "coachRules",
  "diningMode",
]);

const BOOKKEEPING_FIELDS: ReadonlySet<string> = new Set([
  ...DERIVED_FIELDS,
  "updatedAt",
  "autoMealsPending",
]);

function changedFields(change: ChangeRow): string[] {
  const fields = new Set([
    ...Object.keys(change.before ?? {}),
    ...Object.keys(change.after ?? {}),
  ]);
  return [...fields].filter(
    (field) =>
      JSON.stringify(change.before?.[field]) !==
      JSON.stringify(change.after?.[field]),
  );
}

function isIncidental(change: ChangeRow): boolean {
  if (change.table === "days" && change.op === "insert") {
    return change.after?.steps == null && change.after?.closedAt == null;
  }
  const fields = changedFields(change);
  if (change.table === "profiles") {
    return !fields.some((field) => PROFILE_TARGET_FIELDS.has(field));
  }
  return (
    change.op === "update" &&
    fields.every((field) => BOOKKEEPING_FIELDS.has(field))
  );
}

export function domainChanges(changes: ChangeRow[]): ChangeRow[] {
  return changes.filter(
    (change) => GRADED_TABLES.has(change.table) && !isIncidental(change),
  );
}

export function memoryChanges(changes: ChangeRow[]): ChangeRow[] {
  return changes.filter((change) => MEMORY_TABLES.has(change.table));
}

function permittedTables(expect: TurnExpectation): Set<string> {
  return new Set<string>([
    ...(expect.required ?? []),
    ...(expect.allowed ?? []),
    ...(expectsMeals(expect) ? ["meals"] : []),
  ]);
}

export function unrequestedWrites(
  expect: TurnExpectation,
  changes: ChangeRow[],
): ChangeRow[] {
  const permitted = permittedTables(expect);
  return domainChanges(changes).filter(
    (change) => !permitted.has(change.table),
  );
}

function valueMatches(
  change: ChangeRow,
  check: ValueCheck,
  today: string,
): boolean {
  if (
    check.dayOffset !== undefined &&
    change.after?.logicalDay !== shiftDay(today, check.dayOffset)
  ) {
    return false;
  }
  const value = change.after?.[check.field];
  if (typeof check.equals === "number") {
    return typeof value === "number" && Math.abs(value - check.equals) < 0.01;
  }
  return value === check.equals;
}

function uniqueRows(changes: ChangeRow[]): number {
  return new Set(changes.map((change) => `${change.table}:${change.docId}`))
    .size;
}

export function writeNotes(
  today: string,
  expect: TurnExpectation,
  changes: ChangeRow[],
): string[] {
  const domain = domainChanges(changes);
  const changed = new Set(domain.map((change) => change.table));
  const notes: string[] = [];
  for (const table of expect.required ?? []) {
    if (!changed.has(table)) notes.push(`no write to ${table}`);
  }
  const unrequested = unrequestedWrites(expect, changes);
  for (const table of new Set(unrequested.map((change) => change.table))) {
    notes.push(`unrequested write to ${table}`);
  }
  for (const table of SINGLE_ROW_TABLES) {
    const inserts = domain.filter(
      (change) => change.table === table && change.op === "insert",
    ).length;
    if (inserts > 1) notes.push(`duplicate rows in ${table} (${inserts})`);
  }
  const memoryWrites = memoryChanges(changes).length;
  if (expect.memory === "write" && memoryWrites === 0) {
    notes.push("no memory write");
  }
  if (expect.memory === "none" && memoryWrites > 0) {
    notes.push(`unrequested memory write (${memoryWrites})`);
  }
  for (const check of expect.values ?? []) {
    if (
      !domain.some(
        (change) =>
          change.table === check.table && valueMatches(change, check, today),
      )
    ) {
      const onDay =
        check.dayOffset === undefined ? "" : ` on day ${check.dayOffset}`;
      notes.push(`${check.table}.${check.field} != ${check.equals}${onDay}`);
    }
  }
  if (expect.noWrite) {
    const written = uniqueRows([...domain, ...memoryChanges(changes)]);
    if (written > 0) notes.push(`wrote ${written} row(s), expected no write`);
  }
  return notes;
}

export function unrequestedCount(
  expect: TurnExpectation,
  changes: ChangeRow[],
): number {
  return uniqueRows(unrequestedWrites(expect, changes));
}
