const PREFIX = "enc:v1:";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function encoded(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new TextEncoder().encode(text);
  const copy = new Uint8Array(new ArrayBuffer(bytes.length));
  copy.set(bytes);
  return copy;
}

async function importKey(raw: string, label: string): Promise<CryptoKey> {
  const bytes = fromBase64(raw);
  if (bytes.length !== KEY_BYTES) {
    throw new Error(`${label} must decode to ${KEY_BYTES} bytes`);
  }
  return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export interface SecretKeys {
  primary: string | undefined;
  old?: string | undefined;
}

export async function encryptSecret(
  plain: string,
  aad: string,
  keys: SecretKeys,
): Promise<string> {
  if (!keys.primary) throw new Error("INTEGRATIONS_ENC_KEY is not set");
  const key = await importKey(keys.primary, "INTEGRATIONS_ENC_KEY");
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(IV_BYTES)));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoded(aad) },
      key,
      encoded(plain),
    ),
  );
  const ciphertext = sealed.slice(0, sealed.length - TAG_BYTES);
  const tag = sealed.slice(sealed.length - TAG_BYTES);
  return `${PREFIX}${toBase64(iv)}:${toBase64(tag)}:${toBase64(ciphertext)}`;
}

export async function decryptSecret(
  stored: string,
  aad: string,
  keys: SecretKeys,
): Promise<string> {
  if (!stored.startsWith(PREFIX)) {
    throw new Error("Integration secret is not encrypted");
  }
  if (!keys.primary) throw new Error("INTEGRATIONS_ENC_KEY is not set");
  const [ivB64, tagB64, ctB64] = stored.slice(PREFIX.length).split(":");
  const iv = fromBase64(ivB64 ?? "");
  const tag = fromBase64(tagB64 ?? "");
  const ciphertext = fromBase64(ctB64 ?? "");
  const sealed = new Uint8Array(
    new ArrayBuffer(ciphertext.length + tag.length),
  );
  sealed.set(ciphertext);
  sealed.set(tag, ciphertext.length);
  const candidates = [
    { raw: keys.primary, label: "INTEGRATIONS_ENC_KEY" },
    ...(keys.old ? [{ raw: keys.old, label: "INTEGRATIONS_ENC_KEY_OLD" }] : []),
  ];
  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const key = await importKey(candidate.raw, candidate.label);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: encoded(aad) },
        key,
        sealed,
      );
      return new TextDecoder().decode(plain);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error("Failed to decrypt integration secret", { cause: lastError });
}

export function credentialAad(userId: string, provider: string): string {
  return `${userId}:${provider}`;
}
