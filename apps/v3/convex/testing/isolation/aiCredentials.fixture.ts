import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";

async function saveForA({ asA }: Harness) {
  await asA.mutation(api.aiCredentials.save, {
    provider: "groq",
    apiKeyEnc: "a-cipher",
    model: "m",
  });
}

async function aUnchanged({ asA }: Harness) {
  expect(await asA.query(api.aiCredentials.activeKey, {})).toEqual({
    provider: "groq",
    model: "m",
    reasoningEffort: "low",
    apiKeyEnc: "a-cipher",
  });
}

export const isolationCases: IsolationCases = {
  "aiCredentials:save": async (h) => {
    await saveForA(h);
    await h.asB.mutation(api.aiCredentials.save, {
      provider: "groq",
      apiKeyEnc: "b-cipher",
      model: "x",
    });
    await aUnchanged(h);
  },
  "aiCredentials:setup": async (h) => {
    await saveForA(h);
    expect(await h.asB.query(api.aiCredentials.setup, {})).toEqual({
      active: null,
      saved: [],
    });
  },
  "aiCredentials:activeKey": async (h) => {
    await saveForA(h);
    expect(await h.asB.query(api.aiCredentials.activeKey, {})).toBeNull();
  },
  "aiCredentials:providerKey": async (h) => {
    await saveForA(h);
    expect(
      await h.asB.query(api.aiCredentials.providerKey, { provider: "groq" }),
    ).toBeNull();
  },
  "aiCredentials:activate": async (h) => {
    await saveForA(h);
    expect(
      await h.asB.mutation(api.aiCredentials.activate, { provider: "groq" }),
    ).toBe(false);
  },
  "aiCredentials:updateModel": async (h) => {
    await saveForA(h);
    await h.asB.mutation(api.aiCredentials.updateModel, {
      provider: "groq",
      model: "hijack",
    });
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
