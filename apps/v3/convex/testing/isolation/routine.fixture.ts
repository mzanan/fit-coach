import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";

const MONDAY = "2027-01-04";

async function routineOfA({ asA }: Harness) {
  await asA.mutation(api.routine.saveSlot, { weekday: 1, label: "Push" });
  return await asA.mutation(api.routine.saveExercise, {
    label: "Push",
    name: "Bench",
    currentWeight: 60,
  });
}

async function sameRoutine(h: Harness) {
  expect(await h.asA.query(api.routine.slots, {})).toMatchObject([
    { weekday: 1, label: "Push" },
  ]);
  expect(
    await h.asA.query(api.routine.exercises, { label: "Push" }),
  ).toMatchObject([{ name: "Bench", currentWeight: 60, sort: 0 }]);
}

export const isolationCases: IsolationCases = {
  "routine:slots": async (h) => {
    await routineOfA(h);
    expect(await h.asB.query(api.routine.slots, {})).toEqual([]);
  },
  "routine:exercises": async (h) => {
    await routineOfA(h);
    expect(await h.asB.query(api.routine.exercises, { label: "Push" })).toEqual(
      [],
    );
  },
  "routine:today": async (h) => {
    await routineOfA(h);
    expect(await h.asB.query(api.routine.today, { day: MONDAY })).toEqual({
      label: null,
      exercises: [],
    });
  },
  "routine:saveSlot": async (h) => {
    await routineOfA(h);
    await h.asB.mutation(api.routine.saveSlot, { weekday: 1, label: "Legs" });
    await sameRoutine(h);
  },
  "routine:deleteSlot": async (h) => {
    await routineOfA(h);
    await h.asB.mutation(api.routine.deleteSlot, { weekday: 1 });
    await sameRoutine(h);
  },
  "routine:saveExercise": async (h) => {
    const id = await routineOfA(h);
    await expect(
      h.asB.mutation(api.routine.saveExercise, {
        id,
        label: "Push",
        name: "Bench",
        currentWeight: 1,
      }),
    ).rejects.toThrow();
    await sameRoutine(h);
  },
  "routine:deleteExercise": async (h) => {
    const id = await routineOfA(h);
    await expect(
      h.asB.mutation(api.routine.deleteExercise, { id }),
    ).rejects.toThrow();
    await sameRoutine(h);
  },
  "routine:reorderExercises": async (h) => {
    const id = await routineOfA(h);
    await expect(
      h.asB.mutation(api.routine.reorderExercises, {
        order: [{ id, sort: 5 }],
      }),
    ).rejects.toThrow();
    await sameRoutine(h);
  },
  "routine:startFromRoutine": async (h) => {
    await routineOfA(h);
    expect(
      await h.asB.mutation(api.routine.startFromRoutine, { day: MONDAY }),
    ).toEqual({
      ok: false,
      error: "No routine set for today",
    });
    expect(await h.asA.query(api.workouts.forDay, { day: MONDAY })).toBeNull();
  },
};
