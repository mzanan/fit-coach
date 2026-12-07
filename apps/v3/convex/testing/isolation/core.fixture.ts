import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "users:ensureMe": async ({ asB, userBId }) => {
    const me = await asB.mutation(api.users.ensureMe, {
      analyticsConsent: false,
    });
    expect(me._id).toBe(userBId);
  },
  "users:me": async ({ asB, userBId }) => {
    expect((await asB.query(api.users.me, {}))._id).toBe(userBId);
  },
};
