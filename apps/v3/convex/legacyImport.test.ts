import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { OWNER_INDEX, type ImportRow, type UpsertReport } from "./legacyImport";
import { IMPORT_RESULT_MAX_BYTES } from "./importFiles";
import schema from "./schema";
import { normalizeSearch } from "@/lib/search";
import { modules } from "./test.setup";

type Args = Record<string, unknown>;

function mutation<Result>(name: string) {
  return makeFunctionReference<"mutation", Args, Result>(
    `legacyImport:${name}`,
  );
}

function query<Result>(name: string) {
  return makeFunctionReference<"query", Args, Result>(`legacyImport:${name}`);
}

const ref = {
  upsertCatalogItems: mutation<UpsertReport>("upsertCatalogItems"),
  upsertCatalogAliases: mutation<UpsertReport>("upsertCatalogAliases"),
  upsertMeals: mutation<UpsertReport>("upsertMeals"),
  upsertDays: mutation<UpsertReport>("upsertDays"),
  upsertWorkouts: mutation<UpsertReport>("upsertWorkouts"),
  upsertProfile: mutation<UpsertReport>("upsertProfile"),
  upsertRoutineSlots: mutation<UpsertReport>("upsertRoutineSlots"),
  upsertRoutineVersions: mutation<UpsertReport>("upsertRoutineVersions"),
  upsertWriteChanges: mutation<UpsertReport>("upsertWriteChanges"),
  upsertImportFiles: mutation<UpsertReport>("upsertImportFiles"),
  deleteRows: mutation<{ deleted: number; refused: string[] }>("deleteRows"),
  recountDays: mutation<{ updated: number; isDone: boolean }>("recountDays"),
  recountCatalogItems: mutation<{ updated: number; isDone: boolean }>(
    "recountCatalogItems",
  ),
  findUser: query<{ userIds: string[] }>("findUser"),
  missingExercises: query<{ missing: string[] }>("missingExercises"),
  rowsPage: query<{
    page: { _id: string; legacyId?: string }[];
    isDone: boolean;
  }>("rowsPage"),
};

const createdAt = 1_700_000_000_000;

function item(legacyId: string, name = "Bowl"): ImportRow<"catalogItems"> {
  return {
    legacyId,
    name,
    proteinG: 30,
    alcoholG: 0,
    isComposable: false,
    archived: false,
    delivery: false,
    dinnerOnly: false,
    components: [
      {
        key: "component-1",
        name: "rice",
        groupName: "base",
        sort: 0,
        proteinG: 4,
        fatG: 1,
        carbsG: 40,
        alcoholG: 0,
      },
    ],
    createdAt,
    updatedAt: createdAt,
  };
}

function meal(
  legacyId: string,
  catalogItemLegacyId?: string,
): ImportRow<"meals"> {
  return {
    legacyId,
    logicalDay: "2026-11-01",
    category: "lunch",
    name: "Bowl",
    proteinG: 30,
    fatG: 10,
    carbsG: 50,
    alcoholG: 0,
    catalogItemLegacyId,
    createdAt,
  };
}

async function setup() {
  const t = convexTest(schema, modules);
  const insertUser = (email: string, subject: string) =>
    t.run((ctx) =>
      ctx.db.insert("users", {
        tokenIdentifier: `https://clerk.test|${subject}`,
        clerkId: subject,
        email,
        name: subject,
        createdAt,
      }),
    );
  const userId = await insertUser("owner@example.com", "owner");
  const otherId = await insertUser("other@example.com", "other");
  await t.run((ctx) =>
    ctx.db.insert("exerciseCatalog", {
      externalId: "0025",
      name: "Bench press",
      gifPath: "0025.gif",
    }),
  );
  return { t, userId, otherId };
}

type Harness = Awaited<ReturnType<typeof setup>>;

async function rowsOf<
  T extends "catalogItems" | "meals" | "days" | "workouts" | "writeChanges",
>(h: Harness, table: T) {
  return await h.t.run((ctx) => ctx.db.query(table).collect());
}

describe("legacy upserts", () => {
  it("writes nothing new when the same batch runs twice", async () => {
    const h = await setup();
    const rows = [item("i1"), item("i2", "Soup")];
    expect(
      await h.t.mutation(ref.upsertCatalogItems, { userId: h.userId, rows }),
    ).toMatchObject({
      inserted: 2,
      updated: 0,
      unchanged: 0,
    });
    const before = await rowsOf(h, "catalogItems");
    expect(
      await h.t.mutation(ref.upsertCatalogItems, { userId: h.userId, rows }),
    ).toMatchObject({
      inserted: 0,
      updated: 0,
      unchanged: 2,
    });
    expect(await rowsOf(h, "catalogItems")).toEqual(before);
  });

  it("updates a row whose Neon copy changed, keeping derived and tombstone fields", async () => {
    const h = await setup();
    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1")],
    });
    const [stored] = await rowsOf(h, "catalogItems");
    await h.t.run((ctx) =>
      ctx.db.patch(stored._id, { timesLogged: 7, deletedAt: 5 }),
    );
    expect(
      await h.t.mutation(ref.upsertCatalogItems, {
        userId: h.userId,
        rows: [item("i1", "Renamed")],
      }),
    ).toMatchObject({ updated: 1 });
    const [updated] = await rowsOf(h, "catalogItems");
    expect(updated).toMatchObject({
      _id: stored._id,
      name: "Renamed",
      timesLogged: 7,
      deletedAt: 5,
    });
  });

  it("keeps v3 counters, marks imported days done and drops a parent link Neon cleared", async () => {
    const h = await setup();
    const day = {
      legacyId: "d1",
      logicalDay: "2026-11-01",
      dayType: "gym",
      createdAt,
    };
    await h.t.mutation(ref.upsertDays, { userId: h.userId, rows: [day] });
    const [storedDay] = await rowsOf(h, "days");
    await h.t.run((ctx) =>
      ctx.db.patch(storedDay._id, { autoMealsPending: true, mealCount: 3 }),
    );
    await h.t.mutation(ref.upsertDays, {
      userId: h.userId,
      rows: [{ ...day, dayType: "rest" }],
    });
    const [reimported] = await rowsOf(h, "days");
    expect(reimported).toMatchObject({ dayType: "rest", mealCount: 3 });
    expect(reimported.autoMealsPending).toBeUndefined();

    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1")],
    });
    await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1", "i1")],
    });
    await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1")],
    });
    expect((await rowsOf(h, "meals"))[0].catalogItemId).toBeUndefined();
  });

  it("resolves parents by legacyId and reports what it cannot resolve", async () => {
    const h = await setup();
    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1")],
    });
    const [stored] = await rowsOf(h, "catalogItems");

    const meals = await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1", "i1"), meal("m2", "gone"), meal("m3")],
    });
    expect(meals).toMatchObject({ inserted: 3, skipped: [] });
    expect(meals.unresolved).toEqual([
      { key: "m2", field: "catalogItemId", ref: "gone" },
    ]);
    const byLegacy = new Map(
      (await rowsOf(h, "meals")).map((row) => [row.legacyId, row]),
    );
    expect(byLegacy.get("m1")?.catalogItemId).toBe(stored._id);
    expect(byLegacy.get("m2")?.catalogItemId).toBeUndefined();

    const aliases = await h.t.mutation(ref.upsertCatalogAliases, {
      userId: h.userId,
      rows: [
        {
          legacyId: "a1",
          itemLegacyId: "i1",
          aliasNorm: "bowl",
          source: "user",
          createdAt,
        },
        {
          legacyId: "a2",
          itemLegacyId: "missing",
          aliasNorm: "soup",
          source: "user",
          createdAt,
        },
      ],
    });
    expect(aliases.inserted).toBe(1);
    expect(aliases.skipped).toEqual([
      { key: "a2", reason: "Missing parent catalogItems missing" },
    ]);
  });

  it("never resolves a parent that belongs to another user", async () => {
    const h = await setup();
    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.otherId,
      rows: [item("i1")],
    });
    const report = await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1", "i1")],
    });
    expect(report.unresolved).toEqual([
      { key: "m1", field: "catalogItemId", ref: "i1" },
    ]);
    const takeover = await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1")],
    });
    expect(takeover.skipped).toEqual([
      { key: "i1", reason: "The legacyId belongs to another user" },
    ]);
  });

  it("resolves exercise references through exerciseCatalog.externalId", async () => {
    const h = await setup();
    const report = await h.t.mutation(ref.upsertWorkouts, {
      userId: h.userId,
      rows: [
        {
          legacyId: "w1",
          logicalDay: "2026-11-01",
          createdAt,
          exercises: [
            {
              key: "e1",
              name: "Bench",
              sort: 0,
              exerciseExternalId: "0025",
              sets: [
                {
                  key: "s1",
                  setIndex: 1,
                  reps: 8,
                  perSide: false,
                  isPr: false,
                },
              ],
            },
            {
              key: "e2",
              name: "Mystery",
              sort: 1,
              exerciseExternalId: "9999",
              sets: [],
            },
          ],
        },
      ],
    });
    expect(report.unresolved).toEqual([
      { key: "w1", field: "exerciseCatalogId", ref: "9999" },
    ]);
    const [workout] = await rowsOf(h, "workouts");
    const exerciseId = await h.t.run(
      async (ctx) => (await ctx.db.query("exerciseCatalog").first())?._id,
    );
    expect(workout.exercises[0].exerciseCatalogId).toBe(exerciseId);
    expect(workout.exercises[1].exerciseCatalogId).toBeUndefined();
    expect(workout.exercises[0].sets).toHaveLength(1);
    expect(
      await h.t.query(ref.missingExercises, {
        externalIds: ["0025", "9999", "9999"],
      }),
    ).toEqual({ missing: ["9999"] });
  });

  it("refuses to duplicate a v3 row that holds the same natural key", async () => {
    const h = await setup();
    await h.t.run((ctx) =>
      ctx.db.insert("days", {
        userId: h.userId,
        createdAt,
        logicalDay: "2026-11-01",
        dayType: "gym",
        mealCount: 0,
      }),
    );
    const report = await h.t.mutation(ref.upsertDays, {
      userId: h.userId,
      rows: [
        {
          legacyId: "d1",
          logicalDay: "2026-11-01",
          dayType: "rest",
          createdAt,
        },
      ],
    });
    expect(report.inserted).toBe(0);
    expect(report.skipped[0].reason).toMatch(/^Conflicts with days /);
  });

  it("upserts the profile by its user index and keeps a missing createdAt stable", async () => {
    const h = await setup();
    const profile = {
      sex: "male",
      timezone: "Asia/Ho_Chi_Minh",
      dayCutoffHour: 4,
      createdAt,
      updatedAt: createdAt,
    };
    expect(
      await h.t.mutation(ref.upsertProfile, {
        userId: h.userId,
        rows: [profile],
      }),
    ).toMatchObject({ inserted: 1 });
    expect(
      await h.t.mutation(ref.upsertProfile, {
        userId: h.userId,
        rows: [profile],
      }),
    ).toMatchObject({ unchanged: 1 });

    const slot = { legacyId: "s1", weekday: 1, label: "Push" };
    await h.t.mutation(ref.upsertRoutineSlots, {
      userId: h.userId,
      rows: [slot],
    });
    expect(
      await h.t.mutation(ref.upsertRoutineSlots, {
        userId: h.userId,
        rows: [slot],
      }),
    ).toMatchObject({
      unchanged: 1,
    });
  });

  it("reports a routine over the JSON size limit instead of truncating it", async () => {
    const h = await setup();
    const report = await h.t.mutation(ref.upsertRoutineVersions, {
      userId: h.userId,
      rows: [
        {
          legacyId: "rv1",
          name: "Huge",
          routine: { text: "x".repeat(300 * 1024) },
          createdAt,
        },
      ],
    });
    expect(report.inserted).toBe(0);
    expect(report.skipped[0]).toMatchObject({
      key: "rv1",
      reason: expect.stringContaining("the limit is"),
    });
  });
});

const EXISTING_ITEMS = [
  { name: "Grilled chicken bowl", proteinG: 40 },
  { name: "Beef pho", proteinG: 28 },
  { name: "Greek yogurt", proteinG: 17 },
];

describe("catalog items the user already has", () => {
  it("adopts items with the same normalized name instead of duplicating them", async () => {
    const h = await setup();
    await h.t.run(async (ctx) => {
      for (const existing of EXISTING_ITEMS) {
        await ctx.db.insert("catalogItems", {
          userId: h.userId,
          name: existing.name,
          proteinG: existing.proteinG,
          fatG: 5,
          carbsG: 10,
          alcoholG: 0,
          isComposable: false,
          archived: false,
          delivery: false,
          dinnerOnly: false,
          components: [],
          timesLogged: 0,
          createdAt,
          updatedAt: createdAt,
        });
      }
    });
    const [first, second] = EXISTING_ITEMS;
    const rows = [
      item("i1", `  ${first.name.toUpperCase()} `),
      item("i2", second.name),
      item("i3", "Something only Neon has"),
    ];
    const report = await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows,
    });
    expect(report).toMatchObject({ inserted: 1, adopted: 2, updated: 0 });

    const items = await rowsOf(h, "catalogItems");
    expect(items).toHaveLength(EXISTING_ITEMS.length + 1);
    const byName = new Map<string, number>();
    for (const row of items) {
      const key = normalizeSearch(row.name);
      byName.set(key, (byName.get(key) ?? 0) + 1);
    }
    expect(byName.get(normalizeSearch(first.name))).toBe(1);
    expect(byName.get(normalizeSearch(second.name))).toBe(1);
    const adopted = items.find((row) => row.legacyId === "i2");
    expect(adopted).toMatchObject({ name: second.name, proteinG: 30 });

    expect(
      await h.t.mutation(ref.upsertCatalogItems, { userId: h.userId, rows }),
    ).toMatchObject({ inserted: 0, adopted: 0, updated: 0, unchanged: 3 });
    expect(await rowsOf(h, "catalogItems")).toHaveLength(
      EXISTING_ITEMS.length + 1,
    );
  });
});

describe("import files", () => {
  it("reports a result over the import file cap", async () => {
    const h = await setup();
    const file = {
      legacyId: "f1",
      name: "notes.md",
      status: "done" as const,
      chunkIndex: 1,
      chunkTotal: 1,
      createdAt,
      startedAt: createdAt,
      updatedAt: createdAt,
    };
    const report = await h.t.mutation(ref.upsertImportFiles, {
      userId: h.userId,
      rows: [
        { ...file, result: "x".repeat(300 * 1024) },
        {
          ...file,
          legacyId: "f2",
          name: "big.md",
          result: "x".repeat(IMPORT_RESULT_MAX_BYTES + 1),
        },
      ],
    });
    expect(report.inserted).toBe(1);
    expect(report.skipped).toEqual([
      { key: "f2", reason: expect.stringContaining("the limit is") },
    ]);
  });
});

describe("history", () => {
  it("emits no history rows for imported writes", async () => {
    const h = await setup();
    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1")],
    });
    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1", "Renamed")],
    });
    await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1", "i1")],
    });
    expect(await rowsOf(h, "writeChanges")).toEqual([]);
  });

  it("stores legacy write_changes as read-only legacy rows", async () => {
    const h = await setup();
    const row: ImportRow<"writeChanges"> = {
      legacyId: "42",
      legacySource: "mcp",
      table: "meals",
      op: "update",
      docId: "meal-1",
      before: { name: "A" },
      after: { name: "B" },
      createdAt,
    };
    await h.t.mutation(ref.upsertWriteChanges, {
      userId: h.userId,
      rows: [row],
    });
    expect(
      await h.t.mutation(ref.upsertWriteChanges, {
        userId: h.userId,
        rows: [row],
      }),
    ).toMatchObject({
      unchanged: 1,
    });
    const stored = await rowsOf(h, "writeChanges");
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      source: "legacy",
      legacySource: "mcp",
      legacyId: "42",
      userId: h.userId,
    });
    expect(stored[0].receiptId).toBeUndefined();
  });
});

describe("prune", () => {
  it("deletes only that user's imported rows", async () => {
    const h = await setup();
    await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1"), meal("m2")],
    });
    await h.t.mutation(ref.upsertMeals, {
      userId: h.otherId,
      rows: [meal("o1")],
    });
    const nativeId = await h.t.run((ctx) =>
      ctx.db.insert("meals", {
        userId: h.userId,
        createdAt,
        logicalDay: "2026-11-01",
        category: "lunch",
        name: "Made in v3",
        proteinG: 1,
        fatG: 1,
        carbsG: 1,
        alcoholG: 0,
      }),
    );
    const listed = await h.t.query(ref.rowsPage, {
      userId: h.userId,
      table: "meals",
      fields: ["legacyId"],
      paginationOpts: { numItems: 50, cursor: null },
    });
    expect(listed.page).toHaveLength(3);
    for (const row of listed.page) {
      expect(
        Object.keys(row).every(
          (field) => field === "_id" || field === "legacyId",
        ),
      ).toBe(true);
    }
    const stale = listed.page.find((row) => row.legacyId === "m2");
    const other = (await rowsOf(h, "meals")).find(
      (row) => row.legacyId === "o1",
    );

    const result = await h.t.mutation(ref.deleteRows, {
      userId: h.userId,
      table: "meals",
      ids: [stale?._id, other?._id, nativeId],
    });
    expect(result).toEqual({ deleted: 1, refused: [other?._id, nativeId] });
    const left = (await rowsOf(h, "meals"))
      .map((row) => row.legacyId ?? row.name)
      .sort();
    expect(left).toEqual(["Made in v3", "m1", "o1"]);
  });
});

describe("support functions", () => {
  it("recounts mealCount and timesLogged from live rows", async () => {
    const h = await setup();
    await h.t.mutation(ref.upsertCatalogItems, {
      userId: h.userId,
      rows: [item("i1"), item("i2")],
    });
    await h.t.mutation(ref.upsertDays, {
      userId: h.userId,
      rows: [
        { legacyId: "d1", logicalDay: "2026-11-01", dayType: "gym", createdAt },
      ],
    });
    await h.t.mutation(ref.upsertMeals, {
      userId: h.userId,
      rows: [meal("m1", "i1"), meal("m2", "i1"), meal("m3")],
    });
    const [tombstoned] = (await rowsOf(h, "meals")).filter(
      (row) => row.legacyId === "m3",
    );
    await h.t.run((ctx) => ctx.db.patch(tombstoned._id, { deletedAt: 1 }));

    const days = await h.t.mutation(ref.recountDays, {
      userId: h.userId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(days).toMatchObject({ updated: 1, isDone: true });
    expect((await rowsOf(h, "days"))[0].mealCount).toBe(2);

    const items = await rowsOf(h, "catalogItems");
    const [i1] = items.filter((row) => row.legacyId === "i1");
    await h.t.mutation(ref.recountCatalogItems, {
      userId: h.userId,
      counts: [{ itemId: i1._id, count: 2 }],
      paginationOpts: { numItems: 10, cursor: null },
    });
    const counted = new Map(
      (await rowsOf(h, "catalogItems")).map((row) => [
        row.legacyId,
        row.timesLogged,
      ]),
    );
    expect(counted).toEqual(
      new Map([
        ["i1", 2],
        ["i2", 0],
      ]),
    );
    expect(await rowsOf(h, "writeChanges")).toEqual([]);
  });

  it("finds the Convex user by email regardless of case", async () => {
    const h = await setup();
    expect(
      await h.t.query(ref.findUser, { email: "Owner@Example.com" }),
    ).toEqual({ userIds: [h.userId] });
    expect(
      await h.t.query(ref.findUser, { email: "nobody@example.com" }),
    ).toEqual({ userIds: [] });
  });

  it("lists rows through an index that starts with userId for every imported table", () => {
    for (const [table, index] of Object.entries(OWNER_INDEX)) {
      const found = schema.tables[table as keyof typeof OWNER_INDEX]
        [" indexes"]()
        .find((candidate) => candidate.indexDescriptor === index);
      expect(found?.fields[0], table).toBe("userId");
    }
  });
});
