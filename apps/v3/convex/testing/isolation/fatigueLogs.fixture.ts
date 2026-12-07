import { expect } from "vitest";
import { api } from "../../_generated/api";
import { daysAgo, todayOfDefaults } from "../body.fixture";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "fatigueLogs:save": async ({ asA, asB }) => {
    await asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      score: 2,
    });
    await asB.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      sleepHours: 8,
    });
    const [mine] = await asA.query(api.fatigueLogs.day, {
      day: todayOfDefaults(),
    });
    expect(mine).toMatchObject({ score: 2, sleepHours: null });
  },
  "fatigueLogs:day": async ({ asA, asB }) => {
    await asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      score: 2,
    });
    expect(
      await asB.query(api.fatigueLogs.day, { day: todayOfDefaults() }),
    ).toEqual([]);
  },
  "fatigueLogs:recentAverage": async ({ asA, asB }) => {
    await asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      score: 2,
    });
    expect(
      await asB.query(api.fatigueLogs.recentAverage, { since: daysAgo(13) }),
    ).toBeNull();
  },
};
