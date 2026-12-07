import { describe, expect, it } from "vitest";
import { toBatches, invalidFieldName } from "../scripts/legacyImport/batches";
import {
  mapCatalogItems,
  mapDay,
  mapImportFile,
  mapMeal,
  mapProfile,
  mapRoutineSlot,
  mapUserRule,
  mapWorkouts,
  mapWriteChange,
} from "../scripts/legacyImport/mappers";
import {
  compareParity,
  macrosByDay,
  type ParitySnapshot,
} from "../scripts/legacyImport/paritySnapshot";
import type {
  CatalogComponentRow,
  CatalogItemRow,
  ImportFileRow,
  MealRow,
  ProfileRow,
  WorkoutExerciseRow,
  WorkoutRow,
  WorkoutSetRow,
  WriteChangeRow,
} from "../scripts/legacyImport/rows";

const at = new Date("2026-11-01T08:30:00.000Z");
const later = new Date("2026-11-02T08:30:00.000Z");

const profile: ProfileRow = {
  user_id: "u1",
  sex: "male",
  birth_year: 1995,
  height_cm: null,
  timezone: "Asia/Ho_Chi_Minh",
  day_cutoff_hour: 4,
  protein_target: 160,
  fat_min: null,
  fat_max: null,
  fat_floor: null,
  carbs_gym: null,
  carbs_rest: null,
  calories_target: null,
  calories_rest: null,
  seeded_at: later,
  ai_provider: null,
  coach_rules: "Be brief",
  summary_rules: null,
  dining_mode: null,
  chat_language: "es",
  current_location: null,
  created_at: at,
  updated_at: later,
};

const item: CatalogItemRow = {
  id: "item-1",
  user_id: "u1",
  name: "Bowl",
  place: null,
  protein_g: null,
  fat_g: 10,
  carbs_g: 50,
  alcohol_g: 0,
  fat_quality: null,
  notes: null,
  is_composable: true,
  archived: false,
  delivery: true,
  dinner_only: false,
  company: null,
  closed_weekdays: null,
  auto_day_type: null,
  auto_category: null,
  created_at: at,
  updated_at: later,
};

function component(
  id: string,
  sort: number,
  itemId = "item-1",
): CatalogComponentRow {
  return {
    id,
    item_id: itemId,
    user_id: "u1",
    name: `part ${id}`,
    group_name: "base",
    protein_g: 1,
    fat_g: 2,
    carbs_g: 3,
    alcohol_g: 0,
    fat_quality: id === "c2" ? "good" : null,
    sort,
  };
}

const meal: MealRow = {
  id: "meal-1",
  user_id: "u1",
  logical_day: "2026-11-01",
  category: "lunch",
  name: "Bowl",
  place: null,
  protein_g: 30,
  fat_g: 10,
  carbs_g: 50,
  alcohol_g: 0,
  fat_quality: null,
  catalog_item_id: "item-1",
  created_at: at,
};

describe("row mappers", () => {
  it("renames snake_case columns, drops nulls and converts timestamps to epoch ms", () => {
    const mapped = mapProfile(profile);
    expect(mapped).toEqual({
      sex: "male",
      birthYear: 1995,
      timezone: "Asia/Ho_Chi_Minh",
      dayCutoffHour: 4,
      proteinTarget: 160,
      seededAt: later.getTime(),
      coachRules: "Be brief",
      chatLanguage: "es",
      createdAt: at.getTime(),
      updatedAt: later.getTime(),
    });
    expect(
      Object.entries(mapped).filter(([, value]) => value === null),
    ).toEqual([]);
    expect("heightCm" in mapped ? mapped.heightCm : undefined).toBeUndefined();
  });

  it("keeps zero and false instead of treating them as missing", () => {
    const mapped = mapCatalogItems([item], [])[0];
    expect(mapped.alcoholG).toBe(0);
    expect(mapped.archived).toBe(false);
    expect(mapped.proteinG).toBeUndefined();
    expect(mapped.components).toEqual([]);
    expect(mapped.legacyId).toBe("item-1");
  });

  it("embeds components in their item, ordered by sort", () => {
    const [mapped] = mapCatalogItems(
      [item],
      [component("c2", 1), component("c1", 0), component("other", 0, "item-2")],
    );
    expect(mapped.components).toEqual([
      {
        key: "c1",
        name: "part c1",
        groupName: "base",
        sort: 0,
        proteinG: 1,
        fatG: 2,
        carbsG: 3,
        alcoholG: 0,
      },
      {
        key: "c2",
        name: "part c2",
        groupName: "base",
        sort: 1,
        proteinG: 1,
        fatG: 2,
        carbsG: 3,
        alcoholG: 0,
        fatQuality: "good",
      },
    ]);
  });

  it("carries parent references as legacy ids for the mutation to resolve", () => {
    expect(mapMeal(meal)).toMatchObject({
      legacyId: "meal-1",
      catalogItemLegacyId: "item-1",
      createdAt: at.getTime(),
    });
    expect(
      mapMeal({ ...meal, catalog_item_id: null }).catalogItemLegacyId,
    ).toBeUndefined();
  });

  it("embeds exercises and sets in their workout, in order", () => {
    const workout: WorkoutRow = {
      id: "w1",
      user_id: "u1",
      logical_day: "2026-11-01",
      label: "Push",
      notes: null,
      created_at: at,
    };
    const exercises: WorkoutExerciseRow[] = [
      {
        id: "e2",
        workout_id: "w1",
        user_id: "u1",
        name: "Dips",
        sort: 1,
        notes: null,
        exercise_catalog_id: null,
      },
      {
        id: "e1",
        workout_id: "w1",
        user_id: "u1",
        name: "Bench",
        sort: 0,
        notes: "slow",
        exercise_catalog_id: "0025",
      },
    ];
    const sets: WorkoutSetRow[] = [
      {
        id: "s2",
        exercise_id: "e1",
        user_id: "u1",
        set_index: 2,
        reps: 6,
        weight: 62.5,
        per_side: false,
        is_pr: true,
      },
      {
        id: "s1",
        exercise_id: "e1",
        user_id: "u1",
        set_index: 1,
        reps: 8,
        weight: null,
        per_side: false,
        is_pr: false,
      },
      {
        id: "s3",
        exercise_id: "e2",
        user_id: "u1",
        set_index: 1,
        reps: null,
        weight: null,
        per_side: true,
        is_pr: false,
      },
    ];
    expect(mapWorkouts([workout], exercises, sets)).toEqual({
      renumbered: { exercises: 0, sets: 0 },
      workouts: [
        {
          legacyId: "w1",
          logicalDay: "2026-11-01",
          label: "Push",
          createdAt: at.getTime(),
          exercises: [
            {
              key: "e1",
              name: "Bench",
              sort: 0,
              notes: "slow",
              exerciseExternalId: "0025",
              sets: [
                {
                  key: "s1",
                  setIndex: 1,
                  reps: 8,
                  perSide: false,
                  isPr: false,
                },
                {
                  key: "s2",
                  setIndex: 2,
                  reps: 6,
                  weight: 62.5,
                  perSide: false,
                  isPr: true,
                },
              ],
            },
            {
              key: "e2",
              name: "Dips",
              sort: 1,
              sets: [{ key: "s3", setIndex: 1, perSide: true, isPr: false }],
            },
          ],
        },
      ],
    });
  });

  it("renumbers duplicate and gapped positions densely and counts the changes", () => {
    const workout: WorkoutRow = {
      id: "w1",
      user_id: "u1",
      logical_day: "2026-11-01",
      label: null,
      notes: null,
      created_at: at,
    };
    const exercise = (id: string, sort: number): WorkoutExerciseRow => ({
      id,
      workout_id: "w1",
      user_id: "u1",
      name: id,
      sort,
      notes: null,
      exercise_catalog_id: null,
    });
    const set = (id: string, setIndex: number): WorkoutSetRow => ({
      id,
      exercise_id: "eb",
      user_id: "u1",
      set_index: setIndex,
      reps: setIndex,
      weight: null,
      per_side: false,
      is_pr: false,
    });
    const { workouts, renumbered } = mapWorkouts(
      [workout],
      [exercise("ec", 5), exercise("eb", 2), exercise("ea", 2)],
      [set("s3", 4), set("s2", 1), set("s1", 1)],
    );
    expect(workouts[0].exercises.map(({ name, sort }) => [name, sort])).toEqual(
      [
        ["ea", 0],
        ["eb", 1],
        ["ec", 2],
      ],
    );
    expect(
      workouts[0].exercises[1].sets.map(({ setIndex, reps }) => [
        setIndex,
        reps,
      ]),
    ).toEqual([
      [1, 1],
      [2, 1],
      [3, 4],
    ]);
    expect(renumbered).toEqual({ exercises: 3, sets: 2 });
  });

  it("uses set_at as createdAt for rules and leaves routine slots without one", () => {
    expect(
      mapUserRule({
        id: "r1",
        user_id: "u1",
        key: "k",
        value: "v",
        set_at: at,
        active: true,
      }),
    ).toEqual({
      legacyId: "r1",
      key: "k",
      value: "v",
      active: true,
      createdAt: at.getTime(),
    });
    expect(
      mapRoutineSlot({ id: "rs1", user_id: "u1", weekday: 1, label: "Push" }),
    ).toEqual({
      legacyId: "rs1",
      weekday: 1,
      label: "Push",
    });
    expect(
      mapDay({
        id: "d1",
        user_id: "u1",
        logical_day: "2026-11-01",
        day_type: "gym",
        steps: 0,
        notes: null,
        closed_at: later,
        created_at: at,
      }),
    ).toEqual({
      legacyId: "d1",
      logicalDay: "2026-11-01",
      dayType: "gym",
      steps: 0,
      closedAt: later.getTime(),
      createdAt: at.getTime(),
    });
  });

  it("maps legacy history and keeps the original source", () => {
    const change: WriteChangeRow = {
      id: "42",
      user_id: "u1",
      source: "mcp",
      table_name: "meals",
      op: "update",
      row_id: "meal-1",
      before: { name: "A" },
      after: null,
      created_at: at,
    };
    expect(mapWriteChange(change)).toEqual({
      ok: true,
      row: {
        legacyId: "42",
        legacySource: "mcp",
        table: "meals",
        op: "update",
        docId: "meal-1",
        before: { name: "A" },
        createdAt: at.getTime(),
      },
    });
    expect(mapWriteChange({ ...change, op: "truncate" })).toEqual({
      ok: false,
      key: "42",
      reason: "Unknown op truncate",
    });
  });

  it("rejects an import file with an unknown status instead of guessing", () => {
    const file: ImportFileRow = {
      id: "f1",
      user_id: "u1",
      name: "notes.md",
      status: "queued",
      chunk_index: 0,
      chunk_total: 0,
      error: null,
      text_hash: null,
      result: null,
      created_at: at,
      started_at: at,
      updated_at: at,
    };
    expect(mapImportFile(file)).toMatchObject({ ok: false, key: "f1" });
    expect(mapImportFile({ ...file, status: "done" })).toMatchObject({
      ok: true,
      row: { status: "done", startedAt: at.getTime() },
    });
  });
});

describe("batching", () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({
    legacyId: `r${index}`,
    text: "x".repeat(100),
  }));

  it("caps batches by row count and by bytes", () => {
    expect(
      toBatches(rows, (row) => row.legacyId, { maxRows: 2 }).batches.map(
        (b) => b.length,
      ),
    ).toEqual([2, 2, 1]);
    expect(
      toBatches(rows, (row) => row.legacyId, {
        maxBytes: 400,
        envelopeBytes: 0,
      }).batches.map((b) => b.length),
    ).toEqual([3, 2]);
  });

  it("reports a row too large for one call instead of truncating it", () => {
    const big = { legacyId: "big", text: "x".repeat(1000) };
    const result = toBatches([big, rows[0]], (row) => row.legacyId, {
      maxBytes: 500,
      envelopeBytes: 0,
    });
    expect(result.batches).toEqual([[rows[0]]]);
    expect(result.rejected).toEqual([
      { key: "big", reason: expect.stringContaining("bytes") },
    ]);
  });

  it("reports field names Convex cannot store", () => {
    expect(invalidFieldName({ a: [{ $ref: 1 }] })).toBe(
      "field $ref starts with $",
    );
    expect(invalidFieldName({ café: 1 })).toContain("not plain ASCII");
    expect(invalidFieldName({ routine: { days: [] } })).toBeNull();
  });
});

describe("parity comparison", () => {
  function snapshot(overrides: Partial<ParitySnapshot> = {}): ParitySnapshot {
    return {
      counts: { meals: 2 },
      macrosByDay: macrosByDay([
        {
          legacyId: "m1",
          logicalDay: "2026-11-01",
          proteinG: 0.1,
          fatG: 1,
          carbsG: 2,
          alcoholG: 0,
        },
        {
          legacyId: "m2",
          logicalDay: "2026-11-01",
          proteinG: 0.2,
          fatG: 1,
          carbsG: 2,
          alcoholG: 0,
        },
        {
          logicalDay: "2026-11-01",
          proteinG: 99,
          fatG: 0,
          carbsG: 0,
          alcoholG: 0,
        },
      ]),
      setsByWorkout: new Map([["w1", 3]]),
      memoryByLegacyId: new Map([["f1", "/memories/a.md abc"]]),
      ...overrides,
    };
  }

  it("passes identical data despite float rounding and ignores rows without legacyId", () => {
    const neon = snapshot({
      macrosByDay: new Map([
        [
          "2026-11-01",
          { meals: 2, proteinG: 0.3, fatG: 2, carbsG: 4, alcoholG: 0 },
        ],
      ]),
    });
    expect(compareParity(neon, snapshot()).every((row) => row.ok)).toBe(true);
  });

  it("flags every kind of difference", () => {
    const convex = snapshot({
      counts: { meals: 1 },
      setsByWorkout: new Map([["w1", 2]]),
      memoryByLegacyId: new Map([["f1", "/memories/a.md def"]]),
    });
    const failed = compareParity(snapshot(), convex).filter((row) => !row.ok);
    expect(failed.map((row) => row.check).sort()).toEqual([
      "memory",
      "rows",
      "sets",
    ]);
  });
});
