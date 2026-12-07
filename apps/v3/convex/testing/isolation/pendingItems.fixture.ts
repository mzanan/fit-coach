import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "pendingItems:list": async ({ t, asB, userAId }) => {
    await t.run((ctx) =>
      ctx.db.insert("pendingItems", {
        userId: userAId,
        createdAt: 1,
        updatedAt: 1,
        kind: "todo",
        text: "Oats",
      }),
    );
    expect(
      await asB.query(api.pendingItems.list, { includeDone: true, limit: 50 }),
    ).toEqual([]);
  },
};
