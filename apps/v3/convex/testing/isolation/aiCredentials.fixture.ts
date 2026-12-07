import { expect } from "vitest";
import { api, internal } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";

async function saveForA({ asA }: Harness) {
  await asA.mutation(internal.aiCredentials.save, {
    provider: "groq",
    apiKeyEnc: "a-cipher",
    model: "m",
  });
}

async function aUnchanged({ t, userAId }: Harness) {
  expect(
    await t.query(internal.aiCredentials.coachActiveKey, { userId: userAId }),
  ).toEqual({
    provider: "groq",
    model: "m",
    reasoningEffort: "low",
    apiKeyEnc: "a-cipher",
  });
}

export const isolationCases: IsolationCases = {
  "aiCredentials:setup": async (h) => {
    await saveForA(h);
    expect(await h.asB.query(api.aiCredentials.setup, {})).toEqual({
      active: null,
      saved: [],
    });
  },
  "aiCredentials:activate": async (h) => {
    await saveForA(h);
    expect(
      await h.asB.mutation(api.aiCredentials.activate, { provider: "groq" }),
    ).toBe(false);
    await aUnchanged(h);
  },
  "aiCredentials:updateReasoningEffort": async (h) => {
    await saveForA(h);
    await h.asB.mutation(api.aiCredentials.updateReasoningEffort, {
      provider: "groq",
      effort: "high",
    });
    await aUnchanged(h);
  },
  "aiCredentials:remove": async (h) => {
    await saveForA(h);
    await h.asB.mutation(api.aiCredentials.remove, { provider: "groq" });
    await aUnchanged(h);
  },
};
