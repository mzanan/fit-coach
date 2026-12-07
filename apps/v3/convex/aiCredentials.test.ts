import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";

describe("aiCredentials", () => {
  it("saves one ciphertext per provider and makes it active", async () => {
    const { t, asA } = await setup();
    await asA.mutation(api.aiCredentials.save, {
      provider: "groq",
      apiKeyEnc: "c1",
      model: "m1",
    });
    await asA.mutation(api.aiCredentials.save, {
      provider: "groq",
      apiKeyEnc: "c2",
      model: "m2",
    });
    await asA.mutation(api.aiCredentials.save, {
      provider: "google",
      apiKeyEnc: "g1",
      model: "gm",
    });

    expect(await asA.query(api.aiCredentials.setup, {})).toEqual({
      active: { provider: "google", model: "gm", reasoningEffort: "low" },
      saved: [
        { provider: "google", model: "gm", reasoningEffort: "low" },
        { provider: "groq", model: "m2", reasoningEffort: "low" },
      ],
    });
    expect(
      await asA.query(api.aiCredentials.providerKey, { provider: "groq" }),
    ).toBe("c2");
    expect(await asA.query(api.aiCredentials.activeKey, {})).toMatchObject({
      provider: "google",
      apiKeyEnc: "g1",
    });
    expect(
      await t.run((ctx) => ctx.db.query("aiCredentials").collect()),
    ).toHaveLength(2);
  });

  it("switches, edits and deletes, falling back to the next saved provider", async () => {
    const { asA } = await setup();
    await asA.mutation(api.aiCredentials.save, {
      provider: "groq",
      apiKeyEnc: "c1",
      model: "m1",
    });
    await asA.mutation(api.aiCredentials.save, {
      provider: "google",
      apiKeyEnc: "g1",
      model: "gm",
    });
    expect(
      await asA.mutation(api.aiCredentials.activate, {
        provider: "openrouter",
      }),
    ).toBe(false);
    expect(
      await asA.mutation(api.aiCredentials.activate, { provider: "groq" }),
    ).toBe(true);
    await asA.mutation(api.aiCredentials.updateModel, {
      provider: "groq",
      model: "m9",
    });
    await asA.mutation(api.aiCredentials.updateReasoningEffort, {
      provider: "groq",
      effort: "high",
    });
    expect((await asA.query(api.aiCredentials.setup, {})).active).toEqual({
      provider: "groq",
      model: "m9",
      reasoningEffort: "high",
    });
    await asA.mutation(api.aiCredentials.remove, { provider: "groq" });
    expect(
      (await asA.query(api.aiCredentials.setup, {})).active?.provider,
    ).toBe("google");
    await asA.mutation(api.aiCredentials.remove, { provider: "google" });
    expect(await asA.query(api.aiCredentials.setup, {})).toEqual({
      active: null,
      saved: [],
    });
    expect(await asA.query(api.aiCredentials.activeKey, {})).toBeNull();
  });
});
