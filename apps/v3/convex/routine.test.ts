import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup, type Harness } from "./testing/harness.fixture";
import { seedExercises, session, set } from "./testing/workoutData.fixture";
import { exerciseKey } from "./testing/embeddedKeys.fixture";

const MONDAY = "2027-01-04";

async function slotRows(h: Harness) {
  return await h.t.run((ctx) => ctx.db.query("routineSlots").collect());
}

async function pushRoutine(h: Harness, currentWeight = 60) {
  await h.asA.mutation(api.routine.saveSlot, { weekday: 1, label: "Push" });
  return await h.asA.mutation(api.routine.saveExercise, {
    label: "Push",
    name: "Bench",
    currentWeight,
    incrementKg: 2.5,
  });
}

async function logBench(
  h: Harness,
  day: string,
  sets: ReturnType<typeof set>[],
) {
  await h.asA.mutation(api.workouts.logSession, {
    day,
    session: session("Other", [{ name: "Bench", sets }]),
  });
}

describe("routine slots", () => {
  it("keeps one live slot per weekday, ordered by weekday", async () => {
    const h = await setup();
    await h.asA.mutation(api.routine.saveSlot, { weekday: 4, label: "Legs" });
    await h.asA.mutation(api.routine.saveSlot, { weekday: 1, label: "Push" });
    await h.asA.mutation(api.routine.saveSlot, { weekday: 1, label: "Push" });
    const slots = await h.asA.query(api.routine.slots, {});
    expect(slots.map((slot) => [slot.weekday, slot.label])).toEqual([
      [1, "Push"],
      [4, "Legs"],
    ]);
    expect(await slotRows(h)).toHaveLength(2);
  });

  it("deletes a slot and lets the weekday be saved again", async () => {
    const h = await setup();
    await h.asA.mutation(api.routine.saveSlot, { weekday: 2, label: "Pull" });
    await h.asA.mutation(api.routine.deleteSlot, { weekday: 2 });
    expect(await h.asA.query(api.routine.slots, {})).toEqual([]);
    await h.asA.mutation(api.routine.saveSlot, { weekday: 2, label: "Pull B" });
    expect(
      (await h.asA.query(api.routine.slots, {})).map((slot) => slot.label),
    ).toEqual(["Pull B"]);
  });

  it("renames the label of its exercises only when no other slot still uses it", async () => {
    const h = await setup();
    await h.asA.mutation(api.routine.saveSlot, { weekday: 1, label: "Push" });
    await h.asA.mutation(api.routine.saveSlot, { weekday: 4, label: "Push" });
    await h.asA.mutation(api.routine.saveExercise, {
      label: "Push",
      name: "Bench",
    });

    await h.asA.mutation(api.routine.saveSlot, { weekday: 1, label: "Upper" });
    expect(
      await h.asA.query(api.routine.exercises, { label: "Push" }),
    ).toHaveLength(1);

    await h.asA.mutation(api.routine.saveSlot, { weekday: 4, label: "Upper" });
    expect(
      await h.asA.query(api.routine.exercises, { label: "Push" }),
    ).toHaveLength(0);
    expect(
      await h.asA.query(api.routine.exercises, { label: "Upper" }),
    ).toHaveLength(1);
  });

  it("validates the slot input", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.routine.saveSlot, { weekday: 7, label: "X" }),
    ).rejects.toThrow("Invalid routine slot");
    await expect(
      h.asA.mutation(api.routine.saveSlot, { weekday: 1, label: "  " }),
    ).rejects.toThrow("Invalid routine slot");
  });
});

describe("routine exercises", () => {
  it("creates with defaults and the catalog name, updates, reorders and tombstones", async () => {
    const h = await setup();
    const ids = await seedExercises(h.t);
    const first = await h.asA.mutation(api.routine.saveExercise, {
      label: "Push",
      name: "barbell BENCH press",
    });
    const second = await h.asA.mutation(api.routine.saveExercise, {
      label: "Push",
      name: "Dips",
      sort: 1,
    });
    let list = await h.asA.query(api.routine.exercises, { label: "Push" });
    expect(list[0]).toMatchObject({
      _id: first,
      name: "barbell bench press",
      exerciseCatalogId: ids["0001"],
      targetSets: 3,
      targetReps: 8,
      perSide: false,
      incrementKg: 2.5,
      active: true,
    });

    await h.asA.mutation(api.routine.saveExercise, {
      id: first,
      label: "Push",
      name: "barbell bench press",
      targetSets: 4,
      currentWeight: 70,
      sort: 0,
    });
    await h.asA.mutation(api.routine.reorderExercises, {
      order: [
        { id: first, sort: 1 },
        { id: second, sort: 0 },
      ],
    });
    list = await h.asA.query(api.routine.exercises, { label: "Push" });
    expect(list.map((row) => row.name)).toEqual([
      "Dips",
      "barbell bench press",
    ]);
    expect(list[1]).toMatchObject({ targetSets: 4, currentWeight: 70 });

    await h.asA.mutation(api.routine.deleteExercise, { id: second });
    expect(
      (await h.asA.query(api.routine.exercises, { label: "Push" })).map(
        (row) => row._id,
      ),
    ).toEqual([first]);
    await expect(
      h.asA.mutation(api.routine.deleteExercise, { id: second }),
    ).rejects.toThrow("Not found");
  });

  it("validates the exercise input", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.routine.saveExercise, {
        label: "Push",
        name: "Bench",
        targetSets: 50,
      }),
    ).rejects.toThrow("Invalid routine exercise");
  });
});

describe("today's routine and progression", () => {
  it("prescribes the next weight after two clean sessions", async () => {
    const h = await setup();
    await pushRoutine(h);
    expect(
      (await h.asA.query(api.routine.today, { day: "2027-01-05" })).label,
    ).toBeNull();

    let today = await h.asA.query(api.routine.today, { day: MONDAY });
    expect(today.label).toBe("Push");
    expect(today.exercises[0]).toMatchObject({
      prescribed_weight: 60,
      raise: false,
      last: "--",
    });

    await logBench(h, "2026-12-21", [set(8, 60), set(8, 60)]);
    await logBench(h, "2026-12-28", [set(8, 60), set(9, 60)]);
    today = await h.asA.query(api.routine.today, { day: MONDAY });
    expect(today.exercises[0]).toMatchObject({
      prescribed_weight: 62.5,
      raise: true,
      current_weight: 60,
    });
  });

  it("raises the current weight when the day's sets used the prescribed weight", async () => {
    const h = await setup();
    const exerciseId = await pushRoutine(h);
    await logBench(h, "2026-12-21", [set(8, 60), set(8, 60)]);
    await logBench(h, "2026-12-28", [set(8, 60), set(8, 60)]);

    const workoutId = await h.asA.mutation(api.workouts.ensure, {
      day: MONDAY,
      label: "Push",
    });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Bench",
    });
    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 0),
      reps: 8,
      weight: 60,
      perSide: false,
    });
    let routine = await h.t.run((ctx) =>
      ctx.db.get("routineExercises", exerciseId),
    );
    expect(routine?.currentWeight).toBe(60);

    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 0),
      reps: 8,
      weight: 62.5,
      perSide: false,
    });
    routine = await h.t.run((ctx) =>
      ctx.db.get("routineExercises", exerciseId),
    );
    expect(routine?.currentWeight).toBe(62.5);
  });

  it("raises through a logged session too", async () => {
    const h = await setup();
    const exerciseId = await pushRoutine(h);
    await logBench(h, "2026-12-21", [set(8, 60)]);
    await logBench(h, "2026-12-28", [set(8, 60)]);
    await h.asA.mutation(api.workouts.logSession, {
      day: MONDAY,
      session: session("Push", [{ name: "Bench", sets: [set(8, 62.5)] }]),
    });
    const routine = await h.t.run((ctx) =>
      ctx.db.get("routineExercises", exerciseId),
    );
    expect(routine?.currentWeight).toBe(62.5);
  });
});

describe("routine.startFromRoutine", () => {
  it("fails without a routine and fills an empty workout once", async () => {
    const h = await setup();
    expect(
      await h.asA.mutation(api.routine.startFromRoutine, { day: MONDAY }),
    ).toEqual({
      ok: false,
      error: "No routine set for today",
    });
    await pushRoutine(h);
    await h.asA.mutation(api.routine.saveExercise, {
      label: "Push",
      name: "Dips",
      sort: 1,
    });

    const started = await h.asA.mutation(api.routine.startFromRoutine, {
      day: MONDAY,
    });
    if (!started.ok) throw new Error(started.error);
    const again = await h.asA.mutation(api.routine.startFromRoutine, {
      day: MONDAY,
    });
    expect(again).toEqual(started);

    const view = await h.asA.query(api.workouts.forDay, { day: MONDAY });
    expect(view?.label).toBe("Push");
    expect(
      view?.exercises.map((exercise) => [exercise.sort, exercise.name]),
    ).toEqual([
      [0, "Bench"],
      [1, "Dips"],
    ]);
  });
});
