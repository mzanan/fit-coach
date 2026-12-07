import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";
import { ownedFixtures } from "../tables.fixture";

export const isolationCases: IsolationCases = {
  "plans:forDay": async ({ t, asA, asB, userAId }) => {
    await t.run((ctx) =>
      ctx.db.insert("plans", ownedFixtures.plans({ userId: userAId })),
    );
    expect(
      await asA.query(api.plans.forDay, { day: "2026-12-05" }),
    ).not.toBeNull();
    expect(await asB.query(api.plans.forDay, { day: "2026-12-05" })).toBeNull();
  },
};
