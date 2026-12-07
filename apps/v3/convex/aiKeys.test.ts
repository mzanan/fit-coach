import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NO_TOOLS_MODEL_ERROR,
  UNREADABLE_KEY_ERROR,
} from "@/lib/ai/keyValidation";
import { credentialAad, decryptSecret } from "@/lib/secretCrypto";
import { api } from "./_generated/api";
import * as credentialsModule from "./aiCredentials";
import * as keysModule from "./aiKeys";
import { openApiKey } from "./model/aiKeys";
import {
  clearModelCache,
  credentialRow,
  GROQ_PLAIN_MODEL,
  GROQ_TOOLS_MODEL,
  GROQ_UNKNOWN_MODEL,
  GROQ_URL,
  keysSentTo,
  OPENROUTER_PLAIN_MODEL,
  OPENROUTER_TOOLS_MODEL,
  randomEncKey,
  saveGroqKey,
  stubProviders,
  useTestEncKey,
} from "./testing/aiKeys.fixture";
import { setup } from "./testing/harness.fixture";

const KEY = "gsk_live_a";

function publicExports(module: Record<string, unknown>): string[] {
  return Object.entries(module)
    .filter(([, value]) => (value as { isPublic?: boolean } | null)?.isPublic)
    .map(([name]) => name)
    .sort();
}

describe("aiKeys", () => {
  let encKey: string;

  beforeEach(() => {
    encKey = useTestEncKey();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requires a signed-in user", async () => {
    const { t } = await setup();
    stubProviders([KEY]);
    await expect(
      t.action(api.aiKeys.saveKey, {
        provider: "groq",
        apiKey: KEY,
        model: GROQ_TOOLS_MODEL,
      }),
    ).rejects.toThrow(/Sign in required/);
  });

  it("validates the key with the provider, seals it with the Convex user id and activates it", async () => {
    const { t, asA, userAId, userBId } = await setup();
    const { fetch } = stubProviders([KEY]);

    const result = await saveGroqKey(asA, ` ${KEY} `);

    expect(result.error).toBeUndefined();
    expect(result.models?.map((model) => model.id)).toContain(GROQ_TOOLS_MODEL);
    expect(keysSentTo(fetch, GROQ_URL)).toEqual([KEY]);
    const row = await credentialRow(t, userAId);
    expect(row?.apiKeyEnc.startsWith("enc:v1:")).toBe(true);
    expect(row?.apiKeyEnc).not.toContain(KEY);
    expect(await openApiKey(userAId, "groq", row!.apiKeyEnc)).toBe(KEY);
    expect(
      await decryptSecret(row!.apiKeyEnc, credentialAad(userAId, "groq"), {
        primary: encKey,
      }),
    ).toBe(KEY);
    await expect(
      decryptSecret(row!.apiKeyEnc, credentialAad(userBId, "groq"), {
        primary: encKey,
      }),
    ).rejects.toThrow();
    expect(await openApiKey(userAId, "google", row!.apiKeyEnc)).toBeNull();
    expect(await asA.query(api.aiCredentials.setup, {})).toEqual({
      active: {
        provider: "groq",
        model: GROQ_TOOLS_MODEL,
        reasoningEffort: "low",
      },
      saved: [
        { provider: "groq", model: GROQ_TOOLS_MODEL, reasoningEffort: "low" },
      ],
    });
  });

  it("rejects bad keys, unknown models and models without tools, storing nothing", async () => {
    const { t, asA, userAId } = await setup();
    stubProviders([KEY]);

    expect(await saveGroqKey(asA, "gsk_wrong")).toEqual({
      error: "Groq rejected this API key.",
    });
    expect(await saveGroqKey(asA, KEY, "not-listed")).toEqual({
      error: "Unknown Groq model. Pick one from the list.",
    });
    expect(await saveGroqKey(asA, KEY, GROQ_UNKNOWN_MODEL)).toEqual({
      error: NO_TOOLS_MODEL_ERROR,
    });
    expect(await saveGroqKey(asA, "  ", GROQ_TOOLS_MODEL)).toEqual({
      error: "Enter a key and pick a model.",
    });
    expect(await credentialRow(t, userAId)).toBeNull();
  });

  it("reports a provider outage without storing the key", async () => {
    const { t, asA, userAId } = await setup();
    const { state } = stubProviders([KEY]);
    state.failing = true;
    expect(await saveGroqKey(asA, KEY)).toEqual({
      error: "Could not reach Groq to validate the key. Try again.",
    });
    expect(await credentialRow(t, userAId)).toBeNull();
  });

  it("validates OpenRouter keys and models like the old flow", async () => {
    const { t, asA, userAId } = await setup();
    const orKey = "sk-or-a";
    stubProviders([orKey]);
    const save = (apiKey: string, model: string) =>
      asA.action(api.aiKeys.saveKey, { provider: "openrouter", apiKey, model });

    expect(await save("sk-or-bad", OPENROUTER_TOOLS_MODEL)).toEqual({
      error: "OpenRouter rejected this API key.",
    });
    expect(await save(orKey, "acme/missing")).toEqual({
      error: "Unknown model. Pick one from the list.",
    });
    expect(await save(orKey, OPENROUTER_PLAIN_MODEL)).toEqual({
      error: NO_TOOLS_MODEL_ERROR,
    });
    expect(await save(orKey, OPENROUTER_TOOLS_MODEL)).toEqual({});
    const row = await credentialRow(t, userAId, "openrouter");
    expect(await openApiKey(userAId, "openrouter", row!.apiKeyEnc)).toBe(orKey);
    expect(await asA.action(api.aiKeys.openRouterModels, {})).toEqual([
      expect.objectContaining({ id: OPENROUTER_PLAIN_MODEL }),
      expect.objectContaining({ id: OPENROUTER_TOOLS_MODEL }),
    ]);
  });

  it("lists provider models with the decrypted saved key and never caches errors", async () => {
    const { t, asA } = await setup();
    const { fetch, state } = stubProviders([KEY]);
    await saveGroqKey(asA, KEY);
    await clearModelCache(t);
    fetch.mockClear();

    state.failing = true;
    expect(
      await asA.action(api.aiKeys.listProviderModels, { provider: "groq" }),
    ).toEqual({ status: "error" });
    state.failing = false;

    const listed = await asA.action(api.aiKeys.listProviderModels, {
      provider: "groq",
    });
    expect(listed.status).toBe("ok");
    expect(keysSentTo(fetch, GROQ_URL)).toEqual([KEY, KEY]);

    fetch.mockClear();
    expect(
      await asA.action(api.aiKeys.listProviderModels, { provider: "groq" }),
    ).toEqual(listed);
    expect(fetch).not.toHaveBeenCalled();

    expect(
      await asA.action(api.aiKeys.listProviderModels, { provider: "google" }),
    ).toEqual({ status: "error" });
  });

  it("lists models for a typed key without storing it", async () => {
    const { t, asA, userAId } = await setup();
    const { fetch } = stubProviders([KEY]);
    const listed = await asA.action(api.aiKeys.listModelsWithKey, {
      provider: "groq",
      apiKey: KEY,
    });
    expect(listed.models?.map((model) => model.id)).toContain(GROQ_TOOLS_MODEL);
    expect(keysSentTo(fetch, GROQ_URL)).toEqual([KEY]);
    expect(
      await asA.action(api.aiKeys.listModelsWithKey, {
        provider: "groq",
        apiKey: "gsk_wrong",
      }),
    ).toEqual({ error: "Groq rejected this API key." });
    expect(
      await asA.action(api.aiKeys.listModelsWithKey, {
        provider: "groq",
        apiKey: " ",
      }),
    ).toEqual({ error: "Enter your Groq API key first." });
    expect(await credentialRow(t, userAId)).toBeNull();
  });

  it("fails closed when the stored key was sealed with another encryption key", async () => {
    const { t, asA, userAId } = await setup();
    const { fetch } = stubProviders([KEY]);
    await saveGroqKey(asA, KEY);
    await clearModelCache(t);
    fetch.mockClear();

    process.env.INTEGRATIONS_ENC_KEY = randomEncKey();
    const row = await credentialRow(t, userAId);
    expect(await openApiKey(userAId, "groq", row!.apiKeyEnc)).toBeNull();
    expect(
      await asA.action(api.aiKeys.listProviderModels, { provider: "groq" }),
    ).toEqual({ status: "error" });
    expect(
      await asA.action(api.aiKeys.updateModel, {
        provider: "groq",
        model: GROQ_PLAIN_MODEL,
      }),
    ).toEqual({ error: UNREADABLE_KEY_ERROR });
    expect(await asA.action(api.aiKeys.structuredSupport, {})).toEqual({
      status: "none",
    });
    expect(fetch).not.toHaveBeenCalled();

    process.env.INTEGRATIONS_ENC_KEY_OLD = encKey;
    expect(await openApiKey(userAId, "groq", row!.apiKeyEnc)).toBe(KEY);
  });

  it("updates the model only after validating it against the provider list", async () => {
    const { asA } = await setup();
    stubProviders([KEY]);
    expect(
      await asA.action(api.aiKeys.updateModel, {
        provider: "groq",
        model: GROQ_PLAIN_MODEL,
      }),
    ).toEqual({ error: "Save a key for that provider first." });
    await saveGroqKey(asA, KEY);

    expect(
      await asA.action(api.aiKeys.updateModel, {
        provider: "groq",
        model: GROQ_UNKNOWN_MODEL,
      }),
    ).toEqual({ error: NO_TOOLS_MODEL_ERROR });
    expect(
      await asA.action(api.aiKeys.updateModel, {
        provider: "groq",
        model: GROQ_PLAIN_MODEL,
      }),
    ).toEqual({});
    expect((await asA.query(api.aiCredentials.setup, {})).active?.model).toBe(
      GROQ_PLAIN_MODEL,
    );
  });

  it("reports structured output support of the active model", async () => {
    const { asA } = await setup();
    stubProviders([KEY]);
    expect(await asA.action(api.aiKeys.structuredSupport, {})).toEqual({
      status: "none",
    });
    await saveGroqKey(asA, KEY);
    expect(await asA.action(api.aiKeys.structuredSupport, {})).toEqual({
      status: "ok",
      provider: "groq",
      model: GROQ_TOOLS_MODEL,
    });
    await asA.action(api.aiKeys.updateModel, {
      provider: "groq",
      model: GROQ_PLAIN_MODEL,
    });
    expect(await asA.action(api.aiKeys.structuredSupport, {})).toEqual({
      status: "unsupported",
      provider: "groq",
      model: GROQ_PLAIN_MODEL,
    });
  });

  it("keeps ciphertext and plaintext keys out of every public function", async () => {
    const { asA } = await setup();
    stubProviders([KEY]);
    expect(publicExports(credentialsModule)).toEqual([
      "activate",
      "remove",
      "setup",
      "updateReasoningEffort",
    ]);
    expect(publicExports(keysModule)).toEqual([
      "listModelsWithKey",
      "listProviderModels",
      "openRouterModels",
      "saveKey",
      "structuredSupport",
      "updateModel",
    ]);

    const outputs = [
      await saveGroqKey(asA, KEY),
      await asA.query(api.aiCredentials.setup, {}),
      await asA.action(api.aiKeys.listProviderModels, { provider: "groq" }),
      await asA.action(api.aiKeys.updateModel, {
        provider: "groq",
        model: GROQ_TOOLS_MODEL,
      }),
      await asA.action(api.aiKeys.structuredSupport, {}),
      await asA.mutation(api.aiCredentials.activate, { provider: "groq" }),
    ];
    for (const output of outputs) {
      const text = JSON.stringify(output);
      expect(text).not.toContain("enc:v1:");
      expect(text).not.toContain(KEY);
      expect(text).not.toContain("apiKeyEnc");
    }
  });
});
