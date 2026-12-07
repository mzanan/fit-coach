import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import {
  EXERCISE_SEARCH_PAGE_SIZE,
  datasetRow,
  upsertExerciseRows,
} from "./model/exerciseCatalog";
import { setup } from "./testing/harness.fixture";
import { seedExercises } from "./testing/workoutData.fixture";

describe("exerciseCatalog.search", () => {
  it("lists everything by name when there is no query", async () => {
    const h = await setup();
    await seedExercises(h.t);
    const result = await h.asA.query(api.exerciseCatalog.search, {});
    expect(result.total).toBe(6);
    expect(result.hasMore).toBe(false);
    expect(result.items.map((item) => item.name)).toEqual([
      "band pull apart",
      "barbell bench press",
      "dumbbell curl",
      "incline bench press",
      "plank",
      "sled push",
    ]);
  });

  it("matches name, target or equipment and ranks name prefix first", async () => {
    const h = await setup();
    await seedExercises(h.t);
    const bench = await h.asA.query(api.exerciseCatalog.search, {
      query: "Bench",
    });
    expect(bench.items.map((item) => item.name)).toEqual([
      "barbell bench press",
      "incline bench press",
    ]);
    const byTarget = await h.asA.query(api.exerciseCatalog.search, {
      query: "pector",
    });
    expect(byTarget.total).toBe(2);
    const prefixFirst = await h.asA.query(api.exerciseCatalog.search, {
      query: "ba",
    });
    expect(prefixFirst.items.map((item) => item.name).slice(0, 2)).toEqual([
      "band pull apart",
      "barbell bench press",
    ]);
  });

  it("filters by target and by equipment, with other covering unknown and missing equipment", async () => {
    const h = await setup();
    await seedExercises(h.t);
    const biceps = await h.asA.query(api.exerciseCatalog.search, {
      target: "biceps",
    });
    expect(biceps.items.map((item) => item.name)).toEqual(["dumbbell curl"]);
    const other = await h.asA.query(api.exerciseCatalog.search, {
      equipment: "__other",
    });
    expect(other.items.map((item) => item.name)).toEqual([
      "plank",
      "sled push",
    ]);
    const barbell = await h.asA.query(api.exerciseCatalog.search, {
      equipment: "barbell",
    });
    expect(barbell.total).toBe(2);
  });

  it("pages with the old page size and reports hasMore", async () => {
    const h = await setup();
    const rows = Array.from({ length: EXERCISE_SEARCH_PAGE_SIZE + 5 }, (_, i) =>
      datasetRow({
        id: `x${String(i).padStart(3, "0")}`,
        name: `move ${String(i).padStart(3, "0")}`,
        gif_url: "g.gif",
      }),
    );
    await h.t.run((ctx) => upsertExerciseRows(ctx.db, rows));
    const first = await h.asA.query(api.exerciseCatalog.search, {});
    expect(first.items).toHaveLength(EXERCISE_SEARCH_PAGE_SIZE);
    expect(first.hasMore).toBe(true);
    expect(first.total).toBe(EXERCISE_SEARCH_PAGE_SIZE + 5);
    const second = await h.asA.query(api.exerciseCatalog.search, {
      offset: EXERCISE_SEARCH_PAGE_SIZE,
    });
    expect(second.items).toHaveLength(5);
    expect(second.hasMore).toBe(false);
  });

  it("rejects out-of-range input", async () => {
    const h = await setup();
    await expect(
      h.asA.query(api.exerciseCatalog.search, { offset: -1 }),
    ).rejects.toThrow("Invalid exercise search");
  });
});

describe("exercise seed upsert", () => {
  it("maps dataset rows and upserts by externalId", async () => {
    const h = await setup();
    const row = datasetRow({
      id: "0001",
      name: "bench press",
      equipment: "barbell",
      secondary_muscles: ["triceps"],
      gif_url: "a.gif",
    });
    expect(row).toMatchObject({
      externalId: "0001",
      secondaryMuscles: '["triceps"]',
      gifPath: "a.gif",
    });
    expect(await h.t.run((ctx) => upsertExerciseRows(ctx.db, [row]))).toEqual({
      inserted: 1,
      updated: 0,
    });
    expect(
      await h.t.run((ctx) =>
        upsertExerciseRows(ctx.db, [{ ...row, name: "flat bench press" }]),
      ),
    ).toEqual({ inserted: 0, updated: 1 });
    const docs = await h.t.run((ctx) =>
      ctx.db.query("exerciseCatalog").collect(),
    );
    expect(docs).toHaveLength(1);
    expect(docs[0].name).toBe("flat bench press");
  });
});

describe("exerciseCatalog.upsertRows", () => {
  it("inserts new rows and updates rows with a known externalId", async () => {
    const h = await setup();
    const row = datasetRow({ id: "seed-1", name: "push up", gif_url: "a.gif" });
    expect(
      await h.t.mutation(internal.exerciseCatalog.upsertRows, { rows: [row] }),
    ).toEqual({ inserted: 1, updated: 0 });
    expect(
      await h.t.mutation(internal.exerciseCatalog.upsertRows, {
        rows: [{ ...row, name: "push-up" }],
      }),
    ).toEqual({ inserted: 0, updated: 1 });
  });
});
