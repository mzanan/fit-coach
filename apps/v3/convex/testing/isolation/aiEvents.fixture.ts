import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "aiEvents:log": async ({ asA, asB }) => {
    await asA.mutation(api.aiEvents.log, { kind: "turn_limit_hit" });
    expect(await asB.query(api.aiEvents.recent, {})).toEqual([]);
  },
  "aiEvents:logExchange": async ({ asA, asB }) => {
    await asA.mutation(api.aiEvents.logExchange, {
      provider: "groq",
      model: "m",
      detail: { messageId: "m1", promptHash: "h", promptChars: 1 },
    });
    expect(await asB.query(api.aiEvents.recent, {})).toEqual([]);
  },
  "aiEvents:recent": async ({ asA, asB }) => {
    await asA.mutation(api.aiEvents.log, {
      kind: "tool_gate",
      detail: "a-secret",
    });
    expect(await asA.query(api.aiEvents.recent, {})).toHaveLength(1);
    expect(await asB.query(api.aiEvents.recent, {})).toEqual([]);
  },
};
