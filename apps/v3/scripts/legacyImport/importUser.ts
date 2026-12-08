import type {
  ImportedTable,
  SkippedRow,
  UnresolvedRef,
  UpsertReport,
} from "../../convex/legacyImport";
import { toBatches, type RejectedRow } from "./batches";
import { convexRows, type ConvexCall, type ConvexPage } from "./convexCli";
import { CHAT_TABLE, importCoachChat } from "./importChat";
import {
  mapAiEvent,
  mapBodyMeasurement,
  mapBodyScan,
  mapCatalogAlias,
  mapCatalogItems,
  mapDay,
  mapFatigueLog,
  mapHealthEvent,
  mapImportFile,
  mapMeal,
  mapMemoryFile,
  mapPendingItem,
  mapPlan,
  mapProfile,
  mapPushSubscription,
  mapRoutineExercise,
  mapRoutineSlot,
  mapRoutineVersion,
  mapUserRule,
  mapWorkouts,
  mapWriteChange,
  type Mapped,
} from "./mappers";
import type { LegacyReader } from "./reader";
import { SOURCES, type SourceTable } from "./sources";
import { LEGACY_KEYED_TABLES } from "./tables";
import type { UserPair } from "./users";

const WRITE_CHANGES_PAGE = 1000;
const DELETE_BATCH = 200;
const REPORT_DETAIL_LIMIT = 20;

export interface TableResult {
  table: ImportedTable | typeof CHAT_TABLE;
  rows: number;
  inserted: number;
  adopted: number;
  updated: number;
  unchanged: number;
  skipped: SkippedRow[];
  unresolved: UnresolvedRef[];
}

interface Step {
  table: ImportedTable;
  fn: string;
  rows: object[];
  rejected: RejectedRow[];
  keyOf(row: object): string;
}

interface Context {
  call: ConvexCall;
  reader: LegacyReader;
  users: UserPair;
  log(line: string): void;
}

function emptyResult(table: ImportedTable): TableResult {
  return {
    table,
    rows: 0,
    inserted: 0,
    adopted: 0,
    updated: 0,
    unchanged: 0,
    skipped: [],
    unresolved: [],
  };
}

function legacyKey(row: object): string {
  return String((row as { legacyId?: unknown }).legacyId ?? "");
}

function split<T>(mapped: Mapped<T>[]) {
  const rows: T[] = [];
  const rejected: RejectedRow[] = [];
  for (const item of mapped) {
    if (item.ok) rows.push(item.row);
    else rejected.push({ key: item.key, reason: item.reason });
  }
  return { rows, rejected };
}

async function sendRows(
  ctx: Context,
  step: Step,
  result: TableResult,
): Promise<void> {
  const { batches, rejected } = toBatches(step.rows, step.keyOf);
  result.rows += step.rows.length + step.rejected.length;
  result.skipped.push(...step.rejected, ...rejected);
  for (const rows of batches) {
    const report = await ctx.call<UpsertReport>(step.fn, {
      userId: ctx.users.userId,
      rows,
    });
    result.inserted += report.inserted;
    result.adopted += report.adopted;
    result.updated += report.updated;
    result.unchanged += report.unchanged;
    result.skipped.push(...report.skipped);
    result.unresolved.push(...report.unresolved);
  }
}

async function readSteps(ctx: Context): Promise<Step[]> {
  const id = ctx.users.legacyUserId;
  const read = <Row>(source: SourceTable<Row>) => ctx.reader.all(source, id);
  const [
    profiles,
    catalogItems,
    catalogComponents,
    catalogAliases,
    routineSlots,
    routineExercises,
    routineVersions,
    plans,
    days,
    meals,
    workouts,
    workoutExercises,
    workoutSets,
    bodyScans,
    bodyMeasurements,
    fatigueLogs,
    userRules,
    healthEvents,
    pendingItems,
    memoryFiles,
    pushSubscriptions,
    aiEvents,
    importFiles,
  ] = [
    await read(SOURCES.profiles),
    await read(SOURCES.catalogItems),
    await read(SOURCES.catalogComponents),
    await read(SOURCES.catalogAliases),
    await read(SOURCES.routineSlots),
    await read(SOURCES.routineExercises),
    await read(SOURCES.routineVersions),
    await read(SOURCES.plans),
    await read(SOURCES.days),
    await read(SOURCES.meals),
    await read(SOURCES.workouts),
    await read(SOURCES.workoutExercises),
    await read(SOURCES.workoutSets),
    await read(SOURCES.bodyScans),
    await read(SOURCES.bodyMeasurements),
    await read(SOURCES.fatigueLogs),
    await read(SOURCES.userRules),
    await read(SOURCES.healthEvents),
    await read(SOURCES.pendingItems),
    await read(SOURCES.memoryFiles),
    await read(SOURCES.pushSubscriptions),
    await read(SOURCES.aiEvents),
    await read(SOURCES.importFiles),
  ] as const;

  await reportMissingExercises(ctx, [
    ...routineExercises.map((row) => row.exercise_catalog_id),
    ...workoutExercises.map((row) => row.exercise_catalog_id),
  ]);

  const importFileRows = split(importFiles.map(mapImportFile));
  const mappedWorkouts = mapWorkouts(workouts, workoutExercises, workoutSets);
  ctx.log(
    `workouts: renumbered ${mappedWorkouts.renumbered.exercises} exercise positions and ${mappedWorkouts.renumbered.sets} set numbers`,
  );
  const step = (
    table: ImportedTable,
    fn: string,
    rows: object[],
    keyOf: (row: object) => string = legacyKey,
    rejected: RejectedRow[] = [],
  ): Step => ({ table, fn, rows, rejected, keyOf });

  return [
    step(
      "profiles",
      "upsertProfile",
      profiles.map(mapProfile),
      () => "profile",
    ),
    step(
      "catalogItems",
      "upsertCatalogItems",
      mapCatalogItems(catalogItems, catalogComponents),
    ),
    step(
      "catalogAliases",
      "upsertCatalogAliases",
      catalogAliases.map(mapCatalogAlias),
    ),
    step(
      "routineSlots",
      "upsertRoutineSlots",
      routineSlots.map(mapRoutineSlot),
    ),
    step(
      "routineExercises",
      "upsertRoutineExercises",
      routineExercises.map(mapRoutineExercise),
    ),
    step(
      "routineVersions",
      "upsertRoutineVersions",
      routineVersions.map(mapRoutineVersion),
    ),
    step("plans", "upsertPlans", plans.map(mapPlan)),
    step("days", "upsertDays", days.map(mapDay)),
    step("meals", "upsertMeals", meals.map(mapMeal)),
    step("workouts", "upsertWorkouts", mappedWorkouts.workouts),
    step("bodyScans", "upsertBodyScans", bodyScans.map(mapBodyScan)),
    step(
      "bodyMeasurements",
      "upsertBodyMeasurements",
      bodyMeasurements.map(mapBodyMeasurement),
    ),
    step("fatigueLogs", "upsertFatigueLogs", fatigueLogs.map(mapFatigueLog)),
    step("userRules", "upsertUserRules", userRules.map(mapUserRule)),
    step(
      "healthEvents",
      "upsertHealthEvents",
      healthEvents.map(mapHealthEvent),
    ),
    step(
      "pendingItems",
      "upsertPendingItems",
      pendingItems.map(mapPendingItem),
    ),
    step("memoryFiles", "upsertMemoryFiles", memoryFiles.map(mapMemoryFile)),
    step(
      "pushSubscriptions",
      "upsertPushSubscriptions",
      pushSubscriptions.map(mapPushSubscription),
    ),
    step("aiEvents", "upsertAiEvents", aiEvents.map(mapAiEvent)),
    step(
      "importFiles",
      "upsertImportFiles",
      importFileRows.rows,
      legacyKey,
      importFileRows.rejected,
    ),
  ];
}

async function reportMissingExercises(
  ctx: Context,
  refs: (string | null)[],
): Promise<void> {
  const externalIds = [
    ...new Set(refs.filter((ref): ref is string => ref !== null)),
  ];
  const missing: string[] = [];
  for (let start = 0; start < externalIds.length; start += 500) {
    const result = await ctx.call<{ missing: string[] }>("missingExercises", {
      externalIds: externalIds.slice(start, start + 500),
    });
    missing.push(...result.missing);
  }
  if (!missing.length) {
    ctx.log(
      `exerciseCatalog: all ${externalIds.length} referenced externalIds exist.`,
    );
    return;
  }
  ctx.log(
    `exerciseCatalog: ${missing.length} of ${externalIds.length} referenced externalIds are missing; those links stay empty until the catalog is seeded and the import runs again: ${missing.join(", ")}`,
  );
}

async function importWriteChanges(ctx: Context): Promise<TableResult> {
  const result = emptyResult("writeChanges");
  for await (const page of ctx.reader.pages(
    SOURCES.writeChanges,
    ctx.users.legacyUserId,
    WRITE_CHANGES_PAGE,
  )) {
    const { rows, rejected } = split(page.map(mapWriteChange));
    await sendRows(
      ctx,
      {
        table: "writeChanges",
        fn: "upsertWriteChanges",
        rows,
        rejected,
        keyOf: legacyKey,
      },
      result,
    );
  }
  return result;
}

export async function pruneStale(ctx: Context): Promise<number> {
  let total = 0;
  for (const table of LEGACY_KEYED_TABLES) {
    const live = new Set(
      await ctx.reader.ids(SOURCES[table], ctx.users.legacyUserId),
    );
    const rows = await convexRows<{ _id: string; legacyId?: string }>(
      ctx.call,
      {
        userId: ctx.users.userId,
        table,
        fields: ["legacyId"],
      },
    );
    const stale = rows
      .filter((row) => row.legacyId !== undefined && !live.has(row.legacyId))
      .map((row) => row._id);
    for (let start = 0; start < stale.length; start += DELETE_BATCH) {
      const result = await ctx.call<{ deleted: number; refused: string[] }>(
        "deleteRows",
        {
          userId: ctx.users.userId,
          table,
          ids: stale.slice(start, start + DELETE_BATCH),
        },
      );
      total += result.deleted;
      if (result.refused.length)
        ctx.log(`prune ${table}: refused ${result.refused.join(", ")}`);
    }
    if (stale.length) ctx.log(`prune ${table}: ${stale.length} stale rows`);
  }
  return total;
}

async function recount(
  ctx: Context,
): Promise<{ days: number; catalogItems: number }> {
  const userId = ctx.users.userId;
  let days = 0;
  let cursor: string | null = null;
  for (;;) {
    const page: ConvexPage<never> & { updated: number } = await ctx.call(
      "recountDays",
      {
        userId,
        paginationOpts: { numItems: 100, cursor },
      },
    );
    days += page.updated;
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  const meals = await convexRows<{
    catalogItemId?: string;
    deletedAt?: number;
  }>(ctx.call, {
    userId,
    table: "meals",
    fields: ["catalogItemId", "deletedAt"],
  });
  const tally = new Map<string, number>();
  for (const meal of meals) {
    if (meal.deletedAt !== undefined || meal.catalogItemId === undefined)
      continue;
    tally.set(meal.catalogItemId, (tally.get(meal.catalogItemId) ?? 0) + 1);
  }
  const counts = [...tally].map(([itemId, count]) => ({ itemId, count }));
  let catalogItems = 0;
  cursor = null;
  for (;;) {
    const page: ConvexPage<never> & { updated: number } = await ctx.call(
      "recountCatalogItems",
      {
        userId,
        counts,
        paginationOpts: { numItems: 200, cursor },
      },
    );
    catalogItems += page.updated;
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  return { days, catalogItems };
}

function printResults(ctx: Context, results: TableResult[]): void {
  const header = [
    "table",
    "rows",
    "inserted",
    "adopted",
    "updated",
    "unchanged",
    "skipped",
    "unresolved",
  ];
  const lines = results.map((r) =>
    [
      r.table,
      r.rows,
      r.inserted,
      r.adopted,
      r.updated,
      r.unchanged,
      r.skipped.length,
      r.unresolved.length,
    ].map(String),
  );
  const widths = header.map((title, column) =>
    Math.max(title.length, ...lines.map((line) => line[column].length)),
  );
  const format = (cells: string[]) =>
    cells.map((cell, column) => cell.padEnd(widths[column])).join("  ");
  ctx.log(format(header));
  for (const line of lines) ctx.log(format(line));
  for (const r of results) {
    for (const row of r.skipped.slice(0, REPORT_DETAIL_LIMIT))
      ctx.log(`skipped ${r.table} ${row.key}: ${row.reason}`);
    if (r.skipped.length > REPORT_DETAIL_LIMIT)
      ctx.log(
        `skipped ${r.table}: ${r.skipped.length - REPORT_DETAIL_LIMIT} more`,
      );
    for (const ref of r.unresolved.slice(0, REPORT_DETAIL_LIMIT))
      ctx.log(`unresolved ${r.table} ${ref.key}: ${ref.field} -> ${ref.ref}`);
    if (r.unresolved.length > REPORT_DETAIL_LIMIT)
      ctx.log(
        `unresolved ${r.table}: ${r.unresolved.length - REPORT_DETAIL_LIMIT} more`,
      );
  }
}

export async function importUser(
  ctx: Context,
  { prune }: { prune: boolean },
): Promise<boolean> {
  ctx.log(
    `Neon user ${ctx.users.legacyUserId} -> Convex user ${ctx.users.userId}`,
  );
  if (prune) ctx.log(`prune: deleted ${await pruneStale(ctx)} rows`);
  const results: TableResult[] = [];
  for (const step of await readSteps(ctx)) {
    const result = emptyResult(step.table);
    await sendRows(ctx, step, result);
    results.push(result);
    ctx.log(`${step.table}: ${result.rows} rows sent`);
  }
  results.push(await importWriteChanges(ctx));
  results.push(await importCoachChat(ctx));
  const counters = await recount(ctx);
  printResults(ctx, results);
  ctx.log(
    `recount: mealCount changed on ${counters.days} days, timesLogged changed on ${counters.catalogItems} catalog items`,
  );
  ctx.log("AI credentials are not imported; re-enter them in v3 Settings.");
  return results.every((result) => result.skipped.length === 0);
}

export type ImportContext = Context;
