import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import type {
  LanguageModelV4,
  SharedV4ProviderOptions,
} from "@ai-sdk/provider";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { createGateway } from "ai";

import { EXPLABS_BASE_URL, groqCapability } from "@/lib/ai/modelCatalog";
import type { AiProvider, ReasoningEffort } from "@/lib/ai/options";

export interface ModelRef {
  provider: AiProvider;
  model: string;
  apiKey: string;
  reasoningEffort: ReasoningEffort;
  routeOnly?: string[];
  userId?: string;
}

const RETRYABLE_STATUS = new Set([408, 409, 429]);

function retryDelayMs(headers: Headers): number | undefined {
  const ms = headers.get("retry-after-ms");
  if (ms) {
    const parsed = Number(ms);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const seconds = headers.get("retry-after");
  if (!seconds) return undefined;
  const parsedSeconds = Number(seconds);
  if (!Number.isNaN(parsedSeconds)) return parsedSeconds * 1000;
  const date = Date.parse(seconds);
  return Number.isNaN(date) ? undefined : date - Date.now();
}

function withRetryNotice(
  onRetry: (retryAfterMs: number | undefined) => void,
): typeof fetch {
  return async (input, init) => {
    const response = await fetch(input, init);
    if (RETRYABLE_STATUS.has(response.status) || response.status >= 500) {
      onRetry(retryDelayMs(response.headers));
    }
    return response;
  };
}

export function resolveModel(
  ref: ModelRef,
  onRetry?: (retryAfterMs: number | undefined) => void,
): LanguageModelV4 {
  const customFetch = onRetry ? withRetryNotice(onRetry) : undefined;
  if (ref.provider === "groq") {
    return createGroq({ apiKey: ref.apiKey, fetch: customFetch })(ref.model);
  }
  if (ref.provider === "google") {
    return createGoogleGenerativeAI({ apiKey: ref.apiKey, fetch: customFetch })(
      ref.model,
    );
  }
  if (ref.provider === "gateway") {
    return createGateway({ apiKey: ref.apiKey, fetch: customFetch })(ref.model);
  }
  if (ref.provider === "explabs") {
    return createAnthropic({
      authToken: ref.apiKey,
      baseURL: EXPLABS_BASE_URL,
      fetch: customFetch,
    })(ref.model);
  }
  return createOpenRouter({ apiKey: ref.apiKey, fetch: customFetch })(
    ref.model,
    ref.routeOnly?.length ? { provider: { only: ref.routeOnly } } : {},
  );
}

const GOOGLE_THINKING: Record<ReasoningEffort, number> = {
  none: 0,
  low: 1024,
  medium: 4096,
  high: 8192,
};

export function googleThinkingBudget(ref: ModelRef): number {
  return ref.provider === "google"
    ? GOOGLE_THINKING[ref.reasoningEffort ?? "low"]
    : 0;
}

export const GATEWAY_OPTIONS: SharedV4ProviderOptions = {
  gateway: { caching: "auto" },
};

export function reasoningOptions(
  ref: ModelRef,
): SharedV4ProviderOptions | undefined {
  if (ref.provider === "gateway") return GATEWAY_OPTIONS;
  if (ref.provider === "google") {
    return {
      google: { thinkingConfig: { thinkingBudget: googleThinkingBudget(ref) } },
    };
  }
  if (ref.provider === "groq") {
    const supported =
      groqCapability(ref.model).reasoning && ref.reasoningEffort !== "none";
    return supported
      ? { groq: { reasoningEffort: ref.reasoningEffort } }
      : undefined;
  }
  return {
    openrouter: {
      reasoning: {
        enabled: ref.reasoningEffort !== "none",
        effort: ref.reasoningEffort,
      },
    },
  };
}

export function plainOptions(
  ref: ModelRef,
): SharedV4ProviderOptions | undefined {
  return ref.provider === "google" || ref.provider === "gateway"
    ? reasoningOptions(ref)
    : undefined;
}

export function structuredOptions(
  ref: ModelRef,
): SharedV4ProviderOptions | undefined {
  if (ref.provider === "google") {
    return { google: { thinkingConfig: { thinkingBudget: 0 } } };
  }
  return ref.provider === "gateway" ? GATEWAY_OPTIONS : undefined;
}

export function gatewayReasoning(ref: ModelRef): ReasoningEffort | undefined {
  return ref.provider === "gateway" ? ref.reasoningEffort : undefined;
}

export const COACH_TURN_MAX_TOKENS = 3000;

export function coachMaxOutputTokens(ref: ModelRef): number {
  return COACH_TURN_MAX_TOKENS + googleThinkingBudget(ref);
}
