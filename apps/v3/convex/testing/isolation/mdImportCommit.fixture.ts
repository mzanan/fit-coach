import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";
import { ownedFixtures } from "../tables.fixture";

const payload = {
  days: [
    {
      day: "2026-03-02",
      meals: [
        {
          category: "lunch",
          name: "B lunch",
          protein_g: 1,
          fat_g: 1,
          carbs_g: 1,
        },
      ],
    },
  ],
};

async function importOfA({ t, userAId }: Harness) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const runId = await ctx.db.insert("importRuns", {
      ...ownedFixtures.importRuns({ userId: userAId }),
      createdAt: now,
      updatedAt: now,
      status: "done",
    });
    return runId;
  });
}

export const isolationCases: IsolationCases = {
  "mdImportCommit:commit": async (h) => {
    const runId = await importOfA(h);
    await h.asB.action(api.mdImportCommit.commit, { payload });
    expect(
      await h.t.run((ctx) => ctx.db.get("importRuns", runId)),
    ).not.toBeNull();
    const meals = await h.t.run((ctx) => ctx.db.query("meals").collect());
    expect(meals.map((meal) => meal.userId)).toEqual([h.userBId]);
  },
};
