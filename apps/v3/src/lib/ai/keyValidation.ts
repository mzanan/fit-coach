import type { ModelInfo, ProviderModelsResult } from "@/lib/ai/modelCatalog";
import { PROVIDER_LABEL, type KeyedProvider } from "@/lib/ai/options";
import { canLogMeals } from "@/lib/ai/writeGate";
import { FETCH_TIMEOUT_MS } from "@/lib/constants";

const OPENROUTER_KEY_URL = "https://openrouter.ai/api/v1/key";

export const NO_TOOLS_MODEL_ERROR =
  "This model cannot log meals. Pick one from the list.";
export const UNREADABLE_KEY_ERROR =
  "Your stored key could not be read. Remove it and add it again.";

export async function openRouterKeyError(
  apiKey: string,
): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(OPENROUTER_KEY_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return "Could not reach OpenRouter to validate the key. Try again.";
  }
  if (response.status === 401 || response.status === 403) {
    return "OpenRouter rejected this API key.";
  }
  if (!response.ok) {
    return "Could not validate the key with OpenRouter. Try again.";
  }
  return null;
}

export async function openRouterModelError(
  model: string,
  loadModels: () => Promise<ModelInfo[]>,
): Promise<string | null> {
  try {
    const info = (await loadModels()).find((entry) => entry.id === model);
    if (!info) return "Unknown model. Pick one from the list.";
    return canLogMeals(info) ? null : NO_TOOLS_MODEL_ERROR;
  } catch {
    return "Could not load the model list from OpenRouter. Try again.";
  }
}

export function keyedProviderError(
  provider: KeyedProvider,
  result: ProviderModelsResult,
  model: string | null,
): string | null {
  const label = PROVIDER_LABEL[provider];
  if (result.status === "unauthorized") {
    return `${label} rejected this API key.`;
  }
  if (result.status === "error") {
    return `Could not reach ${label} to validate the key. Try again.`;
  }
  if (model) {
    const entry = result.models.find((candidate) => candidate.id === model);
    if (!entry) return `Unknown ${label} model. Pick one from the list.`;
    if (!canLogMeals(entry)) return NO_TOOLS_MODEL_ERROR;
  }
  return null;
}

export function keyedListError(
  provider: KeyedProvider,
  result: ProviderModelsResult,
): string | null {
  const label = PROVIDER_LABEL[provider];
  if (result.status === "unauthorized") {
    return `${label} rejected this API key.`;
  }
  if (result.status === "error") {
    return `Could not load ${label}'s model list. Try again.`;
  }
  return null;
}
