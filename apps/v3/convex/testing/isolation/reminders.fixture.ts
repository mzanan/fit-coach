import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "reminders:upcoming": async ({ t, asA, asB, userAId }) => {
    await t.run((ctx) =>
      ctx.db.insert("bodyMeasurements", {
        userId: userAId,
        createdAt: 1,
        type: "waist",
        value: 80,
        logicalDay: "2026-11-01",
      }),
    );
    expect(
      await asA.query(api.reminders.upcoming, { today: "2026-12-06" }),
    ).toHaveLength(1);
    expect(
      await asB.query(api.reminders.upcoming, { today: "2026-12-06" }),
    ).toEqual([]);
  },
};
