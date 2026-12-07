import { expect, vi } from "vitest";
import { api } from "../../_generated/api";
import { openApiKey } from "../../model/aiKeys";
import {
  clearModelCache,
  credentialRow,
  GROQ_PLAIN_MODEL,
  GROQ_TOOLS_MODEL,
  GROQ_URL,
  keysSentTo,
  saveGroqKey,
  stubProviders,
  useTestEncKey,
  type FetchMock,
} from "../aiKeys.fixture";
import type { Harness } from "../harness.fixture";
import type { IsolationCase, IsolationCases } from "../isolation.fixture";

const A_KEY = "gsk_a";
const B_KEY = "gsk_b";

type KeyCase = (h: Harness, fetch: FetchMock) => Promise<void>;

function withProviders(run: KeyCase): IsolationCase {
  return async (h) => {
    useTestEncKey();
    const { fetch } = stubProviders([A_KEY, B_KEY]);
    try {
      expect((await saveGroqKey(h.asA, A_KEY)).error).toBeUndefined();
      const before = await credentialRow(h.t, h.userAId);
      fetch.mockClear();
      await run(h, fetch);
      const after = await credentialRow(h.t, h.userAId);
      expect(after).toEqual(before);
      expect(await openApiKey(h.userAId, "groq", after!.apiKeyEnc)).toBe(A_KEY);
      expect(await h.asA.query(api.aiCredentials.setup, {})).toEqual({
        active: {
          provider: "groq",
          model: GROQ_TOOLS_MODEL,
          reasoningEffort: "low",
        },
        saved: [
          { provider: "groq", model: GROQ_TOOLS_MODEL, reasoningEffort: "low" },
        ],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  };
}

export const isolationCases: IsolationCases = {
  "aiKeys:saveKey": withProviders(async (h) => {
    expect(
      (await saveGroqKey(h.asB, B_KEY, GROQ_PLAIN_MODEL)).error,
    ).toBeUndefined();
    const bRow = await credentialRow(h.t, h.userBId);
    expect(await openApiKey(h.userBId, "groq", bRow!.apiKeyEnc)).toBe(B_KEY);
    expect(await openApiKey(h.userAId, "groq", bRow!.apiKeyEnc)).toBeNull();
  }),
  "aiKeys:listProviderModels": withProviders(async (h, fetch) => {
    await clearModelCache(h.t);
    expect(
      await h.asB.action(api.aiKeys.listProviderModels, { provider: "groq" }),
    ).toEqual({ status: "error" });
    expect(keysSentTo(fetch, GROQ_URL)).toEqual([]);
  }),
  "aiKeys:listModelsWithKey": withProviders(async (h, fetch) => {
    const listed = await h.asB.action(api.aiKeys.listModelsWithKey, {
      provider: "groq",
      apiKey: B_KEY,
    });
    expect(listed.error).toBeUndefined();
    expect(keysSentTo(fetch, GROQ_URL)).toEqual([B_KEY]);
    expect(await credentialRow(h.t, h.userBId)).toBeNull();
  }),
  "aiKeys:openRouterModels": withProviders(async (h, fetch) => {
    expect(await h.asB.action(api.aiKeys.openRouterModels, {})).not.toBeNull();
    expect(keysSentTo(fetch, GROQ_URL)).toEqual([]);
  }),
  "aiKeys:updateModel": withProviders(async (h) => {
    expect(
      await h.asB.action(api.aiKeys.updateModel, {
        provider: "groq",
        model: GROQ_PLAIN_MODEL,
      }),
    ).toEqual({ error: "Save a key for that provider first." });
  }),
  "aiKeys:structuredSupport": withProviders(async (h) => {
    expect(await h.asB.action(api.aiKeys.structuredSupport, {})).toEqual({
      status: "none",
    });
  }),
};
