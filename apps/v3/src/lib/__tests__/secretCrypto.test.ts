import { randomBytes } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import * as nodeCrypto from "@/lib/integrations/crypto";
import {
  credentialAad,
  decryptSecret,
  encryptSecret,
} from "@/lib/secretCrypto";

const USER_ID = "k57abc123convexuser";
const AAD = credentialAad(USER_ID, "groq");
const PLAIN = "gsk_live_secret_value";

describe("secretCrypto", () => {
  let primary: string;

  beforeEach(() => {
    primary = randomBytes(32).toString("base64");
    vi.stubEnv("INTEGRATIONS_ENC_KEY", primary);
    vi.stubEnv("INTEGRATIONS_ENC_KEY_OLD", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds the AAD from the Convex user id and the provider", () => {
    expect(AAD).toBe(`${USER_ID}:groq`);
  });

  it("decrypts a value sealed by the Node implementation", async () => {
    const stored = nodeCrypto.encryptSecret(PLAIN, AAD);
    expect(await decryptSecret(stored, AAD, { primary })).toBe(PLAIN);
  });

  it("produces values the Node implementation decrypts", async () => {
    const stored = await encryptSecret(PLAIN, AAD, { primary });
    expect(stored.startsWith("enc:v1:")).toBe(true);
    expect(nodeCrypto.decryptSecret(stored, AAD)).toBe(PLAIN);
  });

  it("fails closed on a different AAD or key", async () => {
    const stored = await encryptSecret(PLAIN, AAD, { primary });
    await expect(
      decryptSecret(stored, credentialAad("other-user", "groq"), { primary }),
    ).rejects.toThrow();
    await expect(
      decryptSecret(stored, AAD, {
        primary: randomBytes(32).toString("base64"),
      }),
    ).rejects.toThrow();
    expect(() =>
      nodeCrypto.decryptSecret(stored, credentialAad(USER_ID, "google")),
    ).toThrow();
  });

  it("falls back to the old key during rotation", async () => {
    const stored = nodeCrypto.encryptSecret(PLAIN, AAD);
    const next = randomBytes(32).toString("base64");
    expect(
      await decryptSecret(stored, AAD, { primary: next, old: primary }),
    ).toBe(PLAIN);
  });

  it("rejects plaintext and a missing key", async () => {
    await expect(decryptSecret(PLAIN, AAD, { primary })).rejects.toThrow(
      /not encrypted/,
    );
    await expect(
      encryptSecret(PLAIN, AAD, { primary: undefined }),
    ).rejects.toThrow(/INTEGRATIONS_ENC_KEY is not set/);
  });
});
