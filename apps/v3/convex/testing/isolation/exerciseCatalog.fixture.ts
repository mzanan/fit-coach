import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";
import { seedExercises } from "../workoutData.fixture";

export const isolationCases: IsolationCases = {
  "exerciseCatalog:search": async ({ t, asA, asB }) => {
    await seedExercises(t);
    const forA = await asA.query(api.exerciseCatalog.search, {
      query: "bench",
    });
    const forB = await asB.query(api.exerciseCatalog.search, {
      query: "bench",
    });
    expect(forB).toEqual(forA);
    expect(forB.total).toBe(2);
  },
};
