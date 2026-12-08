import type { GenericDatabaseWriter } from "convex/server";
import { ConvexError } from "convex/values";
import { Triggers, type Change } from "convex-helpers/server/triggers";
import { canonicalJson } from "../../src/lib/canonicalJson";
import type { DataModel, Doc, TableNames } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { updateMealCounters } from "./counters";
import { HISTORY_ROW_MAX_BYTES, serializeJson } from "./jsonSize";
import type { LiveWriteSource, UserMutationCtx } from "./writeContext";

export const AUDITED_TABLES = [
  "profiles",
  "catalogItems",
  "catalogAliases",
  "days",
  "meals",
  "routineSlots",
  "routineExercises",
  "routineVersions",
  "plans",
  "workouts",
  "bodyScans",
  "bodyMeasurements",
  "fatigueLogs",
  "userRules",
  "healthEvents",
  "pendingItems",
  "memoryFiles",
] as const satisfies readonly TableNames[];

export const UNAUDITED_TABLES = [
  "users",
  "probe",
  "uploads",
  "exerciseCatalog",
  "pushSubscriptions",
  "aiCredentials",
  "aiEvents",
  "importFiles",
  "importRuns",
  "importChunks",
  "writeReceipts",
  "writeChanges",
  "coachTurns",
  "coachJobs",
  "coachLive",
  "coachCalls",
  "modelCatalogCache",
] as const satisfies readonly TableNames[];

export type AuditedTable = (typeof AUDITED_TABLES)[number];

export type Snapshot = Record<string, unknown>;

const audited: ReadonlySet<string> = new Set(AUDITED_TABLES);

export function isAuditedTable(table: string): table is AuditedTable {
  return audited.has(table);
}

export function snapshotOf(
  doc: object | null | undefined,
): Snapshot | undefined {
  if (!doc) return undefined;
  return Object.fromEntries(
    Object.entries(doc).filter(([field]) => !field.startsWith("_")),
  );
}

export function sameSnapshot(a: unknown, b: unknown): boolean {
  return canonicalJson(a ?? null) === canonicalJson(b ?? null);
}

type TriggerCtx = UserMutationCtx & {
  innerDb: GenericDatabaseWriter<DataModel>;
};

function recordChange(table: AuditedTable) {
  return async (ctx: TriggerCtx, change: Change<DataModel, AuditedTable>) => {
    const doc = change.newDoc ?? change.oldDoc;
    if (!doc) return;
    if (doc.userId !== ctx.user._id) {
      throw new ConvexError("Write outside the signed-in user's data");
    }
    const before = snapshotOf(change.oldDoc);
    const after = snapshotOf(change.newDoc);
    if (change.operation === "update" && sameSnapshot(before, after)) return;
    serializeJson(
      `History row for ${table}`,
      { before, after },
      HISTORY_ROW_MAX_BYTES,
    );
    await ctx.innerDb.insert("writeChanges", {
      userId: doc.userId,
      source: ctx.write.source,
      receiptId: ctx.write.receiptId,
      table,
      op: change.operation,
      docId: change.id,
      before,
      after,
      createdAt: Date.now(),
    });
  };
}

const triggers = new Triggers<DataModel, UserMutationCtx>();

for (const table of AUDITED_TABLES) {
  triggers.register(table, recordChange(table));
}

triggers.register("meals", (ctx, change) =>
  updateMealCounters(ctx.innerDb, change),
);

export function withHistory<C extends MutationCtx>(
  ctx: C,
  user: Doc<"users">,
  source: LiveWriteSource = "app",
): C & UserMutationCtx {
  return triggers.wrapDB({ ...ctx, user, write: { source } });
}
