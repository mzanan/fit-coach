import {
  paginationOptsValidator,
  type IndexNames,
  type NamedTableInfo,
  type PaginationOptions,
} from "convex/server";
import { ConvexError, v, type Infer, type Validator } from "convex/values";
import type { DataModel, Id, TableNames } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { sameSnapshot, snapshotOf } from "./model/history";
import {
  assertTextSize,
  HISTORY_ROW_MAX_BYTES,
  JSON_FIELD_MAX_BYTES,
  serializeJson,
} from "./model/jsonSize";
import { IMPORT_RESULT_MAX_BYTES } from "./importFiles";
import {
  importLegacyChat,
  legacyChatExchange,
  legacyChatPage,
  type ChatImportReport,
} from "./model/legacyChat";
import schema from "./schema";
import { normalizeSearch } from "@/lib/search";

type Fields = Record<string, unknown>;

type OwnerIndexMap = {
  [T in TableNames]?: IndexNames<NamedTableInfo<DataModel, T>>;
};

export const OWNER_INDEX = {
  profiles: "by_user",
  catalogItems: "by_user_archived",
  catalogAliases: "by_user_alias",
  routineSlots: "by_user_weekday",
  routineExercises: "by_user_label",
  routineVersions: "by_user_from",
  plans: "by_user_from",
  days: "by_user_day",
  meals: "by_user_day",
  workouts: "by_user_day",
  bodyScans: "by_user_taken",
  bodyMeasurements: "by_user_type_day",
  fatigueLogs: "by_user_day_time",
  userRules: "by_user_active_key",
  healthEvents: "by_user_started",
  pendingItems: "by_user_done",
  memoryFiles: "by_user_path",
  pushSubscriptions: "by_user_endpoint",
  aiEvents: "by_user_created",
  importFiles: "by_user_name",
  writeChanges: "by_user_created",
} as const satisfies OwnerIndexMap;

export type ImportedTable = keyof typeof OWNER_INDEX;

export type LegacyKeyedTable = Exclude<ImportedTable, "profiles">;

const IMPORTED_TABLES = Object.keys(OWNER_INDEX) as ImportedTable[];

export const LEGACY_KEYED_TABLES = IMPORTED_TABLES.filter(
  (table): table is LegacyKeyedTable => table !== "profiles",
);

const importedTable = v.union(
  ...IMPORTED_TABLES.map((table) => v.literal(table)),
);

const legacyKeyedTable = v.union(
  ...LEGACY_KEYED_TABLES.map((table) => v.literal(table)),
);

const tables = schema.tables;
const legacyKey = { legacyId: v.string() };

const exerciseRow = tables.workouts.validator.fields.exercises.element
  .omit("exerciseCatalogId")
  .extend({ exerciseExternalId: v.optional(v.string()) });

export const rowValidators = {
  profiles: tables.profiles.validator.omit("userId", "deletedAt"),
  catalogItems: tables.catalogItems.validator
    .omit("userId", "deletedAt", "legacyId", "timesLogged")
    .extend(legacyKey),
  catalogAliases: tables.catalogAliases.validator
    .omit("userId", "deletedAt", "legacyId", "itemId")
    .extend({ ...legacyKey, itemLegacyId: v.string() }),
  routineSlots: tables.routineSlots.validator
    .omit("userId", "deletedAt", "legacyId", "createdAt")
    .extend({ ...legacyKey, createdAt: v.optional(v.number()) }),
  routineExercises: tables.routineExercises.validator
    .omit("userId", "deletedAt", "legacyId", "exerciseCatalogId")
    .extend({ ...legacyKey, exerciseExternalId: v.optional(v.string()) }),
  routineVersions: tables.routineVersions.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  plans: tables.plans.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  days: tables.days.validator
    .omit("userId", "deletedAt", "legacyId", "mealCount", "autoMealsPending")
    .extend(legacyKey),
  meals: tables.meals.validator
    .omit("userId", "deletedAt", "legacyId", "catalogItemId")
    .extend({ ...legacyKey, catalogItemLegacyId: v.optional(v.string()) }),
  workouts: tables.workouts.validator
    .omit("userId", "deletedAt", "legacyId", "exercises")
    .extend({ ...legacyKey, exercises: v.array(exerciseRow) }),
  bodyScans: tables.bodyScans.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  bodyMeasurements: tables.bodyMeasurements.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  fatigueLogs: tables.fatigueLogs.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  userRules: tables.userRules.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  healthEvents: tables.healthEvents.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  pendingItems: tables.pendingItems.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  memoryFiles: tables.memoryFiles.validator
    .omit("userId", "deletedAt", "legacyId")
    .extend(legacyKey),
  pushSubscriptions: tables.pushSubscriptions.validator
    .omit("userId", "legacyId")
    .extend(legacyKey),
  aiEvents: tables.aiEvents.validator
    .omit("userId", "legacyId")
    .extend(legacyKey),
  importFiles: tables.importFiles.validator
    .omit("userId", "legacyId")
    .extend(legacyKey),
  writeChanges: tables.writeChanges.validator
    .omit("userId", "legacyId", "source", "receiptId")
    .extend(legacyKey),
} satisfies Record<ImportedTable, Validator<Fields, "required", string>>;

export type ImportRow<T extends ImportedTable> = Infer<
  (typeof rowValidators)[T]
>;

export type ImportExercise = Infer<typeof exerciseRow>;

export interface SkippedRow {
  key: string;
  reason: string;
}

export interface UnresolvedRef {
  key: string;
  field: string;
  ref: string;
}

export interface UpsertReport {
  inserted: number;
  adopted: number;
  updated: number;
  unchanged: number;
  skipped: SkippedRow[];
  unresolved: UnresolvedRef[];
}

interface StoredRow extends Fields {
  _id: string;
  userId?: string;
  legacyId?: string;
  deletedAt?: number;
}

interface IndexRange {
  eq(field: string, value: unknown): IndexRange;
}

interface Page {
  page: StoredRow[];
  isDone: boolean;
  continueCursor: string;
}

interface LooseQuery {
  collect(): Promise<StoredRow[]>;
  paginate(options: PaginationOptions): Promise<Page>;
}

interface LooseDb {
  normalizeId(table: string, id: string): string | null;
  get(table: string, id: string): Promise<StoredRow | null>;
  query(table: string): {
    withIndex(index: string, range: (q: IndexRange) => IndexRange): LooseQuery;
  };
  insert(table: string, value: Fields): Promise<string>;
  replace(table: string, id: string, value: Fields): Promise<void>;
  patch(table: string, id: string, value: Fields): Promise<void>;
  delete(table: string, id: string): Promise<void>;
}

function looseDb(ctx: { db: unknown }): LooseDb {
  return ctx.db as LooseDb;
}

type Lookup = {
  index: string;
  eq: readonly (readonly [string, unknown])[];
};

function indexed(db: LooseDb, table: string, { index, eq }: Lookup) {
  return db
    .query(table)
    .withIndex(index, (q) =>
      eq.reduce((range, [field, value]) => range.eq(field, value), q),
    );
}

function byLegacyId(row: { legacyId: string }): Lookup {
  return { index: "by_legacyId", eq: [["legacyId", row.legacyId]] };
}

function ownedBy(
  userId: Id<"users">,
  index: string,
  ...eq: (readonly [string, unknown])[]
): Lookup {
  return { index, eq: [["userId", userId], ...eq] };
}

function sizeFailure(check: () => unknown): string | null {
  try {
    check();
    return null;
  } catch (error) {
    if (error instanceof ConvexError) return error.message;
    throw error;
  }
}

function oversize(label: string, value: unknown, maxBytes: number) {
  return sizeFailure(() => serializeJson(label, value, maxBytes));
}

function oversizeText(label: string, text: string, maxBytes: number) {
  return sizeFailure(() => assertTextSize(label, text, maxBytes));
}

interface Resolver {
  catalogItem(legacyId: string): Promise<Id<"catalogItems"> | undefined>;
  existingItem(name: string): Promise<StoredRow | null>;
  exercise(externalId: string): Promise<Id<"exerciseCatalog"> | undefined>;
}

function resolverFor(ctx: MutationCtx, userId: Id<"users">): Resolver {
  const items = new Map<string, Id<"catalogItems"> | undefined>();
  const exercises = new Map<string, Id<"exerciseCatalog"> | undefined>();
  let byName: Map<string, StoredRow[]> | null = null;
  return {
    async existingItem(name) {
      if (!byName) {
        const rows = await ctx.db
          .query("catalogItems")
          .withIndex("by_user_archived", (q) => q.eq("userId", userId))
          .collect();
        byName = new Map();
        for (const row of rows) {
          if (row.legacyId !== undefined || row.deletedAt !== undefined)
            continue;
          const key = normalizeSearch(row.name);
          byName.set(key, [...(byName.get(key) ?? []), row as StoredRow]);
        }
      }
      return byName.get(normalizeSearch(name))?.shift() ?? null;
    },
    async catalogItem(legacyId) {
      if (!items.has(legacyId)) {
        const found = await ctx.db
          .query("catalogItems")
          .withIndex("by_legacyId", (q) => q.eq("legacyId", legacyId))
          .collect();
        items.set(legacyId, found.find((item) => item.userId === userId)?._id);
      }
      return items.get(legacyId);
    },
    async exercise(externalId) {
      if (!exercises.has(externalId)) {
        const found = await ctx.db
          .query("exerciseCatalog")
          .withIndex("by_externalId", (q) => q.eq("externalId", externalId))
          .first();
        exercises.set(externalId, found?._id);
      }
      return exercises.get(externalId);
    },
  };
}

interface BuildArgs<Row> {
  row: Row;
  existing: StoredRow | null;
  resolve: Resolver;
  note(field: string, ref: string): void;
}

type Built = { fields: Fields } | { skip: string };

interface UpsertSpec<Row> {
  table: ImportedTable;
  keyOf(row: Row): string;
  match(row: Row, userId: Id<"users">): Lookup;
  conflict?(row: Row, userId: Id<"users">): Lookup | null;
  adopt?(row: Row, resolve: Resolver): Promise<StoredRow | null>;
  build?(args: BuildArgs<Row>): Promise<Built> | Built;
}

const DERIVED_DEFAULTS: Partial<Record<ImportedTable, Fields>> = {
  catalogItems: { timesLogged: 0 },
  days: { mealCount: 0 },
};

function preservedFields(table: ImportedTable, existing: StoredRow | null) {
  const imported = new Set(Object.keys(rowValidators[table].fields));
  const kept = Object.entries(existing ?? {}).filter(
    ([field]) =>
      !field.startsWith("_") && field !== "userId" && !imported.has(field),
  );
  return { ...DERIVED_DEFAULTS[table], ...Object.fromEntries(kept) };
}

async function upsertRows<Row extends Fields>(
  ctx: MutationCtx,
  userId: Id<"users">,
  rows: Row[],
  spec: UpsertSpec<Row>,
): Promise<UpsertReport> {
  const db = looseDb(ctx);
  const resolve = resolverFor(ctx, userId);
  const report: UpsertReport = {
    inserted: 0,
    adopted: 0,
    updated: 0,
    unchanged: 0,
    skipped: [],
    unresolved: [],
  };
  for (const row of rows) {
    const key = spec.keyOf(row);
    const candidates = await indexed(
      db,
      spec.table,
      spec.match(row, userId),
    ).collect();
    const owned = candidates.find((doc) => doc.userId === userId) ?? null;
    if (!owned && candidates.length) {
      report.skipped.push({
        key,
        reason: "The legacyId belongs to another user",
      });
      continue;
    }
    const adopted = owned ? null : ((await spec.adopt?.(row, resolve)) ?? null);
    const existing = owned ?? adopted;
    const conflict = spec.conflict?.(row, userId);
    if (conflict) {
      const clash = (await indexed(db, spec.table, conflict).collect()).find(
        (doc) => doc._id !== existing?._id && doc.deletedAt === undefined,
      );
      if (clash) {
        report.skipped.push({
          key,
          reason: `Conflicts with ${spec.table} ${clash._id}`,
        });
        continue;
      }
    }
    const built = spec.build
      ? await spec.build({
          row,
          existing,
          resolve,
          note: (field, ref) => report.unresolved.push({ key, field, ref }),
        })
      : { fields: row };
    if ("skip" in built) {
      report.skipped.push({ key, reason: built.skip });
      continue;
    }
    const doc = {
      ...preservedFields(spec.table, existing),
      ...built.fields,
      userId,
    };
    if (!existing) {
      await db.insert(spec.table, doc);
      report.inserted += 1;
    } else if (adopted) {
      await db.replace(spec.table, adopted._id, doc);
      report.adopted += 1;
    } else if (sameSnapshot(snapshotOf(existing), doc)) {
      report.unchanged += 1;
    } else {
      await db.replace(spec.table, existing._id, doc);
      report.updated += 1;
    }
  }
  return report;
}

function upsertMutation<V extends Validator<Fields, "required", string>>(
  row: V,
  spec: UpsertSpec<Infer<V>>,
) {
  return internalMutation({
    args: { userId: v.id("users"), rows: v.array(row) },
    handler: async (ctx, args): Promise<UpsertReport> =>
      upsertRows(ctx, args.userId, args.rows as Infer<V>[], spec),
  });
}

function legacySpec<T extends LegacyKeyedTable>(
  table: T,
  extra: Omit<UpsertSpec<ImportRow<T>>, "table" | "keyOf" | "match"> = {},
): UpsertSpec<ImportRow<T>> {
  return {
    table,
    keyOf: (row) => row.legacyId,
    match: (row) => byLegacyId(row),
    ...extra,
  };
}

export const upsertProfile = upsertMutation(rowValidators.profiles, {
  table: "profiles",
  keyOf: () => "profile",
  match: (_row, userId) => ownedBy(userId, "by_user"),
});

export const upsertCatalogItems = upsertMutation(
  rowValidators.catalogItems,
  legacySpec("catalogItems", {
    adopt: (row, resolve) => resolve.existingItem(row.name),
  }),
);

export const upsertCatalogAliases = upsertMutation(
  rowValidators.catalogAliases,
  legacySpec("catalogAliases", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_alias", ["aliasNorm", row.aliasNorm]),
    build: async ({ row, resolve }) => {
      const { itemLegacyId, ...fields } = row;
      const itemId = await resolve.catalogItem(itemLegacyId);
      if (!itemId)
        return { skip: `Missing parent catalogItems ${itemLegacyId}` };
      return { fields: { ...fields, itemId } };
    },
  }),
);

export const upsertRoutineSlots = upsertMutation(
  rowValidators.routineSlots,
  legacySpec("routineSlots", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_weekday", ["weekday", row.weekday]),
    build: ({ row, existing }) => ({
      fields: {
        ...row,
        createdAt: row.createdAt ?? existing?.createdAt ?? Date.now(),
      },
    }),
  }),
);

export const upsertRoutineExercises = upsertMutation(
  rowValidators.routineExercises,
  legacySpec("routineExercises", {
    build: async ({ row, resolve, note }) => {
      const { exerciseExternalId, ...fields } = row;
      if (exerciseExternalId === undefined)
        return { fields: { ...fields, exerciseCatalogId: undefined } };
      const exerciseCatalogId = await resolve.exercise(exerciseExternalId);
      if (!exerciseCatalogId) note("exerciseCatalogId", exerciseExternalId);
      return { fields: { ...fields, exerciseCatalogId } };
    },
  }),
);

export const upsertRoutineVersions = upsertMutation(
  rowValidators.routineVersions,
  legacySpec("routineVersions", {
    build: ({ row }) => {
      const tooLarge =
        oversize("routine", row.routine, JSON_FIELD_MAX_BYTES) ??
        oversize("finalRoutine", row.finalRoutine, JSON_FIELD_MAX_BYTES);
      return tooLarge ? { skip: tooLarge } : { fields: row };
    },
  }),
);

export const upsertPlans = upsertMutation(
  rowValidators.plans,
  legacySpec("plans"),
);

export const upsertDays = upsertMutation(
  rowValidators.days,
  legacySpec("days", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_day", ["logicalDay", row.logicalDay]),
    build: ({ row }) => ({ fields: { ...row, autoMealsPending: undefined } }),
  }),
);

export const upsertMeals = upsertMutation(
  rowValidators.meals,
  legacySpec("meals", {
    build: async ({ row, resolve, note }) => {
      const { catalogItemLegacyId, ...fields } = row;
      if (catalogItemLegacyId === undefined)
        return { fields: { ...fields, catalogItemId: undefined } };
      const catalogItemId = await resolve.catalogItem(catalogItemLegacyId);
      if (!catalogItemId) note("catalogItemId", catalogItemLegacyId);
      return { fields: { ...fields, catalogItemId } };
    },
  }),
);

export const upsertWorkouts = upsertMutation(
  rowValidators.workouts,
  legacySpec("workouts", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_day", ["logicalDay", row.logicalDay]),
    build: async ({ row, resolve, note }) => {
      const exercises = [];
      for (const { exerciseExternalId, ...exercise } of row.exercises) {
        if (exerciseExternalId === undefined) {
          exercises.push(exercise);
          continue;
        }
        const exerciseCatalogId = await resolve.exercise(exerciseExternalId);
        if (!exerciseCatalogId) note("exerciseCatalogId", exerciseExternalId);
        exercises.push({ ...exercise, exerciseCatalogId });
      }
      return { fields: { ...row, exercises } };
    },
  }),
);

export const upsertBodyScans = upsertMutation(
  rowValidators.bodyScans,
  legacySpec("bodyScans"),
);

export const upsertBodyMeasurements = upsertMutation(
  rowValidators.bodyMeasurements,
  legacySpec("bodyMeasurements"),
);

export const upsertFatigueLogs = upsertMutation(
  rowValidators.fatigueLogs,
  legacySpec("fatigueLogs", {
    conflict: (row, userId) =>
      ownedBy(
        userId,
        "by_user_day_time",
        ["logicalDay", row.logicalDay],
        ["timeOfDay", row.timeOfDay],
      ),
  }),
);

export const upsertUserRules = upsertMutation(
  rowValidators.userRules,
  legacySpec("userRules", {
    conflict: (row, userId) =>
      row.active
        ? ownedBy(
            userId,
            "by_user_active_key",
            ["active", true],
            ["key", row.key],
          )
        : null,
  }),
);

export const upsertHealthEvents = upsertMutation(
  rowValidators.healthEvents,
  legacySpec("healthEvents"),
);

export const upsertPendingItems = upsertMutation(
  rowValidators.pendingItems,
  legacySpec("pendingItems"),
);

export const upsertMemoryFiles = upsertMutation(
  rowValidators.memoryFiles,
  legacySpec("memoryFiles", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_path", ["path", row.path]),
  }),
);

export const upsertPushSubscriptions = upsertMutation(
  rowValidators.pushSubscriptions,
  legacySpec("pushSubscriptions", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_endpoint", ["endpoint", row.endpoint]),
  }),
);

export const upsertAiEvents = upsertMutation(
  rowValidators.aiEvents,
  legacySpec("aiEvents"),
);

export const upsertImportFiles = upsertMutation(
  rowValidators.importFiles,
  legacySpec("importFiles", {
    conflict: (row, userId) =>
      ownedBy(userId, "by_user_name", ["name", row.name]),
    build: ({ row }) => {
      const tooLarge =
        row.result === undefined
          ? null
          : oversizeText("Import result", row.result, IMPORT_RESULT_MAX_BYTES);
      return tooLarge ? { skip: tooLarge } : { fields: row };
    },
  }),
);

export const upsertWriteChanges = upsertMutation(
  rowValidators.writeChanges,
  legacySpec("writeChanges", {
    build: ({ row }) => {
      const tooLarge = oversize(
        "History row",
        { before: row.before, after: row.after },
        HISTORY_ROW_MAX_BYTES,
      );
      return tooLarge
        ? { skip: tooLarge }
        : { fields: { ...row, source: "legacy" } };
    },
  }),
);

export const findUser = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const emails = [...new Set([email, email.trim().toLowerCase()])];
    const users = await Promise.all(
      emails.map((candidate) =>
        ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", candidate))
          .collect(),
      ),
    );
    return { userIds: [...new Set(users.flat().map((user) => user._id))] };
  },
});

export const missingExercises = internalQuery({
  args: { externalIds: v.array(v.string()) },
  handler: async (ctx, { externalIds }) => {
    const missing: string[] = [];
    for (const externalId of new Set(externalIds)) {
      const found = await ctx.db
        .query("exerciseCatalog")
        .withIndex("by_externalId", (q) => q.eq("externalId", externalId))
        .first();
      if (!found) missing.push(externalId);
    }
    return { missing };
  },
});

function project(doc: StoredRow, fields: readonly string[] | undefined) {
  if (!fields) return doc;
  return Object.fromEntries(
    ["_id", ...fields]
      .filter((field) => field in doc)
      .map((field) => [field, doc[field]]),
  );
}

export const rowsPage = internalQuery({
  args: {
    userId: v.id("users"),
    table: importedTable,
    paginationOpts: paginationOptsValidator,
    fields: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { userId, table, paginationOpts, fields }) => {
    const result = await indexed(
      looseDb(ctx),
      table,
      ownedBy(userId, OWNER_INDEX[table]),
    ).paginate(paginationOpts);
    return {
      page: result.page.map((doc) => project(doc, fields)),
      isDone: result.isDone,
      continueCursor: result.continueCursor,
    };
  },
});

export const deleteRows = internalMutation({
  args: {
    userId: v.id("users"),
    table: legacyKeyedTable,
    ids: v.array(v.string()),
  },
  handler: async (ctx, { userId, table, ids }) => {
    const db = looseDb(ctx);
    let deleted = 0;
    const refused: string[] = [];
    for (const id of ids) {
      const normalized = db.normalizeId(table, id);
      const doc = normalized ? await db.get(table, normalized) : null;
      if (
        !normalized ||
        !doc ||
        doc.userId !== userId ||
        doc.legacyId === undefined
      ) {
        refused.push(id);
        continue;
      }
      await db.delete(table, normalized);
      deleted += 1;
    }
    return { deleted, refused };
  },
});

export const recountDays = internalMutation({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { userId, paginationOpts }) => {
    const result = await ctx.db
      .query("days")
      .withIndex("by_user_day", (q) => q.eq("userId", userId))
      .paginate(paginationOpts);
    let updated = 0;
    for (const day of result.page) {
      const meals = await ctx.db
        .query("meals")
        .withIndex("by_user_day", (q) =>
          q.eq("userId", userId).eq("logicalDay", day.logicalDay),
        )
        .collect();
      const mealCount = meals.filter(
        (meal) => meal.deletedAt === undefined,
      ).length;
      if (mealCount === day.mealCount) continue;
      await ctx.db.patch("days", day._id, { mealCount });
      updated += 1;
    }
    return {
      updated,
      isDone: result.isDone,
      continueCursor: result.continueCursor,
    };
  },
});

export const recountCatalogItems = internalMutation({
  args: {
    userId: v.id("users"),
    counts: v.array(
      v.object({ itemId: v.id("catalogItems"), count: v.number() }),
    ),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { userId, counts, paginationOpts }) => {
    const byItem = new Map(counts.map(({ itemId, count }) => [itemId, count]));
    const result = await ctx.db
      .query("catalogItems")
      .withIndex("by_user_archived", (q) => q.eq("userId", userId))
      .paginate(paginationOpts);
    let updated = 0;
    for (const item of result.page) {
      const timesLogged = byItem.get(item._id) ?? 0;
      if (timesLogged === item.timesLogged) continue;
      await ctx.db.patch("catalogItems", item._id, { timesLogged });
      updated += 1;
    }
    return {
      updated,
      isDone: result.isDone,
      continueCursor: result.continueCursor,
    };
  },
});

export const importChatHistory = internalMutation({
  args: { userId: v.id("users"), rows: v.array(legacyChatExchange) },
  handler: async (ctx, { userId, rows }): Promise<ChatImportReport> =>
    importLegacyChat(ctx, userId, rows),
});

export const chatLegacyIdsPage = internalQuery({
  args: { userId: v.id("users"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { userId, paginationOpts }) =>
    legacyChatPage(ctx, userId, paginationOpts),
});
