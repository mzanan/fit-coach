import {
  credentialAad,
  decryptSecret,
  encryptSecret,
} from "@/lib/secretCrypto";
import { env } from "../_generated/server";

function secretKeys() {
  return {
    primary: env.INTEGRATIONS_ENC_KEY,
    old: env.INTEGRATIONS_ENC_KEY_OLD,
  };
}

export async function sealApiKey(
  userId: string,
  provider: string,
  apiKey: string,
): Promise<string> {
  return await encryptSecret(
    apiKey,
    credentialAad(userId, provider),
    secretKeys(),
  );
}

export async function openApiKey(
  userId: string,
  provider: string,
  apiKeyEnc: string,
): Promise<string | null> {
  try {
    return await decryptSecret(
      apiKeyEnc,
      credentialAad(userId, provider),
      secretKeys(),
    );
  } catch (error) {
    console.error("ai settings: stored key cannot be decrypted", error);
    return null;
  }
}
