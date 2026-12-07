import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "progress:overview": async ({ asA, asB }) => {
    await asA.mutation(api.bodyMeasurements.log, { type: "weight", value: 75 });
    await asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      score: 3,
    });
    const theirs = await asB.query(api.progress.overview, {
      today: "2026-12-06",
    });
    expect(theirs).toMatchObject({
      latestWeight: null,
      fatigue: null,
      scans: [],
    });
  },
};
