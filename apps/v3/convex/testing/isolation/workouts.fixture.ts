import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";
import { session, set } from "../workoutData.fixture";
import { exerciseKey, setKey } from "../embeddedKeys.fixture";

const DAY = "2026-12-07";

async function workoutOfA(h: Harness) {
  const { asA } = h;
  const workoutId = await asA.mutation(api.workouts.ensure, {
    day: DAY,
    label: "A",
  });
  await asA.mutation(api.workouts.addExercise, { workoutId, name: "Bench" });
  await asA.mutation(api.workouts.addSet, {
    workoutId,
    exerciseKey: await exerciseKey(h, workoutId, 0),
    reps: 8,
    weight: 60,
    perSide: false,
  });
  return workoutId;
}

async function sameWorkout(
  h: Harness,
  workoutId: Awaited<ReturnType<typeof workoutOfA>>,
) {
  const doc = await h.t.run((ctx) => ctx.db.get("workouts", workoutId));
  expect(doc?.deletedAt).toBeUndefined();
  expect(doc?.exercises).toHaveLength(1);
  expect(doc?.exercises[0].sets).toMatchObject([{ setIndex: 1, isPr: false }]);
}

export const isolationCases: IsolationCases = {
  "workouts:forDay": async (h) => {
    await workoutOfA(h);
    expect(await h.asB.query(api.workouts.forDay, { day: DAY })).toBeNull();
  },
  "workouts:recent": async (h) => {
    await workoutOfA(h);
    expect(await h.asB.query(api.workouts.recent, {})).toEqual([]);
  },
  "workouts:history": async (h) => {
    await workoutOfA(h);
    expect(
      await h.asB.query(api.workouts.history, { beforeDay: "2027-01-01" }),
    ).toEqual({
      lastByName: {},
      names: [],
      lastLabel: null,
    });
  },
  "workouts:exerciseSessions": async (h) => {
    await workoutOfA(h);
    expect(
      await h.asB.query(api.workouts.exerciseSessions, {
        exerciseName: "Bench",
        limit: 5,
      }),
    ).toEqual([]);
  },
  "workouts:previewSession": async ({ asB }) => {
    const preview = await asB.query(api.workouts.previewSession, {
      session: session("B", [{ name: "Row", sets: [set(5, 50)] }]),
    });
    expect(preview.label).toBe("B");
  },
  "workouts:ensure": async (h) => {
    const workoutId = await workoutOfA(h);
    const otherId = await h.asB.mutation(api.workouts.ensure, {
      day: DAY,
      label: "B",
    });
    expect(otherId).not.toBe(workoutId);
    const doc = await h.t.run((ctx) => ctx.db.get("workouts", workoutId));
    expect(doc?.label).toBe("A");
  },
  "workouts:addExercise": async (h) => {
    const workoutId = await workoutOfA(h);
    await expect(
      h.asB.mutation(api.workouts.addExercise, { workoutId, name: "Row" }),
    ).rejects.toThrow();
    await sameWorkout(h, workoutId);
  },
  "workouts:addSet": async (h) => {
    const workoutId = await workoutOfA(h);
    await expect(
      h.asB.mutation(api.workouts.addSet, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 0),
        reps: 1,
        weight: 1,
        perSide: false,
      }),
    ).rejects.toThrow();
    await sameWorkout(h, workoutId);
  },
  "workouts:toggleSetPr": async (h) => {
    const workoutId = await workoutOfA(h);
    await expect(
      h.asB.mutation(api.workouts.toggleSetPr, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 0),
        setKey: await setKey(h, workoutId, 0, 1),
      }),
    ).rejects.toThrow();
    await sameWorkout(h, workoutId);
  },
  "workouts:deleteSet": async (h) => {
    const workoutId = await workoutOfA(h);
    await expect(
      h.asB.mutation(api.workouts.deleteSet, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 0),
        setKey: await setKey(h, workoutId, 0, 1),
      }),
    ).rejects.toThrow();
    await sameWorkout(h, workoutId);
  },
  "workouts:deleteExercise": async (h) => {
    const workoutId = await workoutOfA(h);
    await expect(
      h.asB.mutation(api.workouts.deleteExercise, {
        workoutId,
        exerciseKey: await exerciseKey(h, workoutId, 0),
      }),
    ).rejects.toThrow();
    await sameWorkout(h, workoutId);
  },
  "workouts:remove": async (h) => {
    const workoutId = await workoutOfA(h);
    await expect(
      h.asB.mutation(api.workouts.remove, { workoutId }),
    ).rejects.toThrow();
    await sameWorkout(h, workoutId);
  },
  "workouts:logSession": async (h) => {
    const workoutId = await workoutOfA(h);
    await h.asB.mutation(api.workouts.logSession, {
      day: DAY,
      session: session("B", [{ name: "Row", sets: [set(5, 50)] }]),
    });
    await sameWorkout(h, workoutId);
    expect(await h.asA.query(api.workouts.recent, {})).toHaveLength(1);
  },
};
