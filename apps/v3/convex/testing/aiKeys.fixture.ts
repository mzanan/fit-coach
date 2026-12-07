import { vi, type Mock } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { Harness } from "./harness.fixture";

export const GROQ_TOOLS_MODEL = "openai/gpt-oss-120b";
export const GROQ_PLAIN_MODEL = "llama-3.3-70b-versatile";
export const GROQ_UNKNOWN_MODEL = "mystery-model";
export const OPENROUTER_TOOLS_MODEL = "acme/tools-model";
export const OPENROUTER_PLAIN_MODEL = "acme/plain-model";

const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const OPENROUTER_KEY_URL = "https://openrouter.ai/api/v1/key";
const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

export function randomEncKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes));
}

export function useTestEncKey(): string {
  const key = randomEncKey();
  process.env.INTEGRATIONS_ENC_KEY = key;
  delete process.env.INTEGRATIONS_ENC_KEY_OLD;
  return key;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function bearer(init?: RequestInit): string | null {
  const headers = new Headers(init?.headers);
  return headers.get("Authorization")?.replace(/^Bearer /, "") ?? null;
}

export interface ProviderStub {
  validKeys: Set<string>;
  failing: boolean;
}

export type FetchMock = Mock<
  (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
>;

export function stubProviders(validKeys: string[]): {
  fetch: FetchMock;
  state: ProviderStub;
} {
  const state: ProviderStub = { validKeys: new Set(validKeys), failing: false };
  const fetchMock: FetchMock = vi.fn(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (state.failing) return json({ error: "down" }, 500);
    if (url === GROQ_MODELS_URL) {
      const key = bearer(init);
      if (!key || !state.validKeys.has(key)) return json({}, 401);
      return json({
        data: [
          { id: GROQ_TOOLS_MODEL },
          { id: GROQ_PLAIN_MODEL },
          { id: GROQ_UNKNOWN_MODEL },
          { id: "whisper-large-v3" },
        ],
      });
    }
    if (url === OPENROUTER_KEY_URL) {
      const key = bearer(init);
      return key && state.validKeys.has(key)
        ? json({ data: {} })
        : json({}, 401);
    }
    if (url === OPENROUTER_MODELS_URL) {
      return json({
        data: [
          {
            id: OPENROUTER_TOOLS_MODEL,
            name: "Tools",
            supported_parameters: ["tools"],
          },
          {
            id: OPENROUTER_PLAIN_MODEL,
            name: "Plain",
            supported_parameters: [],
          },
        ],
      });
    }
    return json({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetch: fetchMock, state };
}

export function keysSentTo(fetchMock: FetchMock, url: string): string[] {
  return fetchMock.mock.calls
    .filter(([input]) => String(input) === url)
    .map(([, init]) => bearer(init) ?? "");
}

export const GROQ_URL = GROQ_MODELS_URL;

export async function saveGroqKey(
  as: Harness["asA"],
  apiKey: string,
  model = GROQ_TOOLS_MODEL,
) {
  return await as.action(api.aiKeys.saveKey, {
    provider: "groq",
    apiKey,
    model,
  });
}

export async function credentialRow(
  t: Harness["t"],
  userId: Id<"users">,
  provider = "groq",
) {
  const rows = await t.run((ctx) => ctx.db.query("aiCredentials").collect());
  return (
    rows.find((row) => row.userId === userId && row.provider === provider) ??
    null
  );
}

export async function clearModelCache(t: Harness["t"]) {
  await t.run(async (ctx) => {
    for (const row of await ctx.db.query("modelCatalogCache").collect()) {
      await ctx.db.delete(row._id);
    }
  });
}
