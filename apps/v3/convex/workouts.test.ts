import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setup, type Harness } from "./testing/harness.fixture";
import { seedExercises, session, set } from "./testing/workoutData.fixture";
import { exerciseKey, setKey } from "./testing/embeddedKeys.fixture";

const DAY = "2026-12-07";

async function workoutDoc(h: Harness, id: Id<"workouts">) {
  return await h.t.run((ctx) => ctx.db.get("workouts", id));
}

async function liveWorkouts(h: Harness) {
  const rows = await h.t.run((ctx) => ctx.db.query("workouts").collect());
  return rows.filter((row) => row.deletedAt === undefined);
}

describe("workouts.ensure", () => {
  it("keeps one live workout per day and updates the label", async () => {
    const h = await setup();
    const first = await h.asA.mutation(api.workouts.ensure, {
      day: DAY,
      label: " Push ",
    });
    const second = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    expect(second).toBe(first);
    expect((await workoutDoc(h, first))?.label).toBe("Push");
    await h.asA.mutation(api.workouts.ensure, { day: DAY, label: "Pull" });
    expect((await workoutDoc(h, first))?.label).toBe("Pull");
    expect(await liveWorkouts(h)).toHaveLength(1);
  });

  it("ignores a tombstoned workout and creates a new one", async () => {
    const h = await setup();
    const first = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.remove, { workoutId: first });
    expect(await h.asA.query(api.workouts.forDay, { day: DAY })).toBeNull();
    const second = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    expect(second).not.toBe(first);
    expect(await liveWorkouts(h)).toHaveLength(1);
  });

  it("rejects a malformed day", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.workouts.ensure, { day: "07/12/2026" }),
    ).rejects.toThrow("Invalid day");
  });
});

describe("exercises and sets inside a workout", () => {
  it("resolves the catalog by name, appends sets and hydrates the day", async () => {
    const h = await setup();
    const ids = await seedExercises(h.t);
    const workoutId = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Barbell Bench Press",
    });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "  Cable fly ",
    });
    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 0),
      reps: 8,
      weight: 60,
      perSide: false,
    });
    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 0),
      reps: 7,
      weight: 60,
      perSide: false,
    });

    const view = await h.asA.query(api.workouts.forDay, { day: DAY });
    expect(view?.exercises.map((exercise) => exercise.name)).toEqual([
      "barbell bench press",
      "Cable fly",
    ]);
    expect(view?.exercises[0]).toMatchObject({
      exerciseCatalogId: ids["0001"],
      gifPath: "gifs/0001.gif",
      meta: "barbell · pectorals",
    });
    expect(view?.exercises[1]).toMatchObject({ gifPath: null, meta: null });
    expect(view?.exercises[0].sets.map((s) => [s.setIndex, s.reps])).toEqual([
      [1, 8],
      [2, 7],
    ]);
  });

  it("toggles a PR, deletes a set and an exercise, and never reuses an exercise sort", async () => {
    const h = await setup();
    const workoutId = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Squat",
    });
    await h.asA.mutation(api.workouts.addExercise, { workoutId, name: "Row" });
    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 1),
      reps: 10,
      weight: 50,
      perSide: false,
    });
    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 1),
      reps: 10,
      weight: 50,
      perSide: false,
    });

    await h.asA.mutation(api.workouts.toggleSetPr, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 1),
      setKey: await setKey(h, workoutId, 1, 2),
    });
    let doc = await workoutDoc(h, workoutId);
    expect(doc?.exercises[1].sets.map((s) => s.isPr)).toEqual([false, true]);

    await h.asA.mutation(api.workouts.deleteSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 1),
      setKey: await setKey(h, workoutId, 1, 1),
    });
    await h.asA.mutation(api.workouts.addSet, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 1),
      reps: 9,
      weight: 50,
      perSide: false,
    });
    doc = await workoutDoc(h, workoutId);
    expect(doc?.exercises[1].sets.map((s) => s.setIndex)).toEqual([2, 3]);

    await h.asA.mutation(api.workouts.deleteExercise, {
      workoutId,
      exerciseKey: await exerciseKey(h, workoutId, 0),
    });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Lunge",
    });
    doc = await workoutDoc(h, workoutId);
    expect(doc?.exercises.map((e) => [e.sort, e.name])).toEqual([
      [1, "Row"],
      [2, "Lunge"],
    ]);

    await expect(
      h.asA.mutation(api.workouts.toggleSetPr, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 1),
        setKey: await setKey(h, workoutId, 1, 9),
      }),
    ).rejects.toThrow("Not found");
    await expect(
      h.asA.mutation(api.workouts.addSet, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 7),
        reps: 1,
        weight: 1,
        perSide: false,
      }),
    ).rejects.toThrow("Not found");
  });

  it("never lets a stale set key reach a set added after a delete", async () => {
    const h = await setup();
    const workoutId = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Squat",
    });
    const squat = await exerciseKey(h, workoutId, 0);
    const addSet = () =>
      h.asA.mutation(api.workouts.addSet, {
        workoutId,
        exerciseKey: squat,
        reps: 5,
        weight: 100,
        perSide: false,
      });
    await addSet();
    await addSet();
    const stale = await setKey(h, workoutId, 0, 2);
    await h.asA.mutation(api.workouts.deleteSet, {
      workoutId,
      exerciseKey: squat,
      setKey: stale,
    });
    await addSet();
    await expect(
      h.asA.mutation(api.workouts.toggleSetPr, {
        workoutId,
        exerciseKey: squat,
        setKey: stale,
      }),
    ).rejects.toThrow("Not found");
    const doc = await workoutDoc(h, workoutId);
    expect(doc?.exercises[0].sets.map((s) => s.isPr)).toEqual([false, false]);
  });

  it("rejects out-of-range sets", async () => {
    const h = await setup();
    const workoutId = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Squat",
    });
    await expect(
      h.asA.mutation(api.workouts.addSet, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 0),
        reps: 8,
        weight: 5000,
        perSide: false,
      }),
    ).rejects.toThrow("Invalid set");
  });

  it("records each write in the history", async () => {
    const h = await setup();
    const workoutId = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Squat",
    });
    const changes = await h.t.run((ctx) =>
      ctx.db.query("writeChanges").collect(),
    );
    expect(
      changes.filter((c) => c.docId === workoutId).map((c) => c.op),
    ).toEqual(["insert", "update"]);
  });
});

describe("workouts.logSession", () => {
  it("logs a session with resolved exercises and replays the same key once", async () => {
    const h = await setup();
    const ids = await seedExercises(h.t);
    const args = {
      day: DAY,
      session: {
        ...session(" Upper A ", [
          { name: "dumbbell curl", sets: [set(10, 12), set(9, 12)] },
        ]),
        notes: " felt good ",
      },
      idempotencyKey: "coach:run1:call1",
    };
    const first = await h.asA.mutation(api.workouts.logSession, args);
    const second = await h.asA.mutation(api.workouts.logSession, args);
    expect(second).toEqual(first);
    expect(first).toMatchObject({
      label: "Upper A",
      exercises: [{ name: "dumbbell curl" }],
    });

    const workouts = await liveWorkouts(h);
    expect(workouts).toHaveLength(1);
    expect(workouts[0]).toMatchObject({ label: "Upper A", notes: "felt good" });
    expect(workouts[0].exercises).toHaveLength(1);
    expect(workouts[0].exercises[0]).toMatchObject({
      exerciseCatalogId: ids["0002"],
    });
    expect(
      workouts[0].exercises[0].sets.map((s) => [s.setIndex, s.reps, s.weight]),
    ).toEqual([
      [1, 10, 12],
      [2, 9, 12],
    ]);
    const receipts = await h.t.run((ctx) =>
      ctx.db.query("writeReceipts").collect(),
    );
    expect(receipts).toMatchObject([
      { tool: "log_workout_session", source: "coach" },
    ]);
  });

  it("appends to an existing workout of the day after its exercises", async () => {
    const h = await setup();
    const workoutId = await h.asA.mutation(api.workouts.ensure, { day: DAY });
    await h.asA.mutation(api.workouts.addExercise, {
      workoutId,
      name: "Squat",
    });
    await h.asA.mutation(api.workouts.logSession, {
      day: DAY,
      session: session("Legs", [{ name: "Lunge", sets: [set(10, 20)] }]),
    });
    const doc = await workoutDoc(h, workoutId);
    expect(doc?.exercises.map((e) => [e.sort, e.name])).toEqual([
      [0, "Squat"],
      [1, "Lunge"],
    ]);
    expect(doc?.label).toBe("Legs");
  });

  it("matches an exercise by catalog id or external id", async () => {
    const h = await setup();
    const ids = await seedExercises(h.t);
    const byId = await h.asA.query(api.workouts.previewSession, {
      session: {
        session_type: "A",
        exercises: [
          {
            name: "whatever",
            exercise_catalog_id: ids["0003"],
            sets: [set(5, 5)],
          },
        ],
      },
    });
    expect(byId.exercises[0]).toMatchObject({
      name: "band pull apart",
      catalogId: ids["0003"],
    });
    const byExternal = await h.asA.query(api.workouts.previewSession, {
      session: {
        session_type: "A",
        exercises: [
          {
            name: "whatever",
            exercise_catalog_id: "0006",
            sets: [set(5, null)],
          },
        ],
      },
    });
    expect(byExternal.exercises[0]).toMatchObject({
      name: "plank",
      catalogId: ids["0006"],
    });
  });

  it("rejects an empty session", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.workouts.logSession, {
        day: DAY,
        session: session("A", []),
      }),
    ).rejects.toThrow("Invalid workout session");
  });
});

async function logOn(
  h: Harness,
  day: string,
  label: string,
  exercises: { name: string; sets: ReturnType<typeof set>[] }[],
) {
  await h.asA.mutation(api.workouts.logSession, {
    day,
    session: session(label, exercises),
  });
}

describe("workout reads", () => {
  it("returns recent live workouts newest first", async () => {
    const h = await setup();
    await logOn(h, "2026-12-01", "A", [{ name: "Squat", sets: [set(5, 100)] }]);
    await logOn(h, "2026-12-03", "B", [{ name: "Row", sets: [set(8, 60)] }]);
    await logOn(h, "2026-12-05", "C", [{ name: "Press", sets: [set(5, 40)] }]);
    const removed = await h.asA.query(api.workouts.forDay, {
      day: "2026-12-05",
    });
    if (!removed) throw new Error("Workout missing");
    await h.asA.mutation(api.workouts.remove, { workoutId: removed._id });
    const recent = await h.asA.query(api.workouts.recent, { limit: 5 });
    expect(recent.map((w) => w.logicalDay)).toEqual([
      "2026-12-03",
      "2026-12-01",
    ]);
    expect(await h.asA.query(api.workouts.recent, { limit: 1 })).toHaveLength(
      1,
    );
  });

  it("builds the history before a day", async () => {
    const h = await setup();
    await logOn(h, "2026-12-01", "Push", [
      { name: "Bench", sets: [set(8, 60), set(8, 60)] },
      { name: "Dips", sets: [set(10, null)] },
    ]);
    await logOn(h, "2026-12-03", "Push B", [
      { name: "bench", sets: [set(6, 65)] },
      { name: "Bench", sets: [set(5, 65), set(5, 65)] },
    ]);
    await logOn(h, DAY, "Today", [{ name: "Bench", sets: [set(1, 1)] }]);

    const history = await h.asA.query(api.workouts.history, { beforeDay: DAY });
    expect(history.lastLabel).toBe("Push B");
    expect(history.names).toEqual(["bench", "Dips"]);
    expect(history.lastByName.bench).toMatchObject({
      day: "2026-12-03",
      displayName: "Bench",
      sets: [
        { reps: 5, weight: 65, per_side: false },
        { reps: 5, weight: 65, per_side: false },
      ],
    });
    expect(history.lastByName.dips.day).toBe("2026-12-01");
    expect(
      await h.asA.query(api.workouts.history, { beforeDay: "2026-11-01" }),
    ).toEqual({
      lastByName: {},
      names: [],
      lastLabel: null,
    });
  });

  it("lists the latest sessions of one exercise", async () => {
    const h = await setup();
    await logOn(h, "2026-12-01", "A", [{ name: "Bench", sets: [set(8, 60)] }]);
    await logOn(h, "2026-12-02", "B", [{ name: "Squat", sets: [set(5, 100)] }]);
    await logOn(h, "2026-12-03", "C", [
      { name: "BENCH", sets: [set(8, 62.5), set(7, 62.5)] },
    ]);
    const sessions = await h.asA.query(api.workouts.exerciseSessions, {
      exerciseName: "bench",
      limit: 5,
    });
    expect(sessions.map((s) => [s.day, s.sets.length])).toEqual([
      ["2026-12-03", 2],
      ["2026-12-01", 1],
    ]);
    expect(
      await h.asA.query(api.workouts.exerciseSessions, {
        exerciseName: "bench",
        limit: 1,
      }),
    ).toHaveLength(1);
  });
});
