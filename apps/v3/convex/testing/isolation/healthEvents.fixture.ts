import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "healthEvents:list": async ({ t, asB, userAId }) => {
    await t.run((ctx) =>
      ctx.db.insert("healthEvents", {
        userId: userAId,
        createdAt: 1,
        updatedAt: 1,
        kind: "injury",
        title: "Knee",
        startedOn: "2026-12-01",
      }),
    );
    expect(
      await asB.query(api.healthEvents.list, {
        includeResolved: true,
        limit: 50,
      }),
    ).toEqual([]);
  },
};
