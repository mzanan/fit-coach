export type FetchKind = "main" | "side" | "other";

export interface TokenUsage {
  input: number;
  output: number;
  cached: number;
  reasoning: number;
}

export interface ResponseFacts {
  servedModel: string | null;
  usage: TokenUsage;
}

type Json = Record<string, unknown>;

export const NO_TOKENS: TokenUsage = {
  input: 0,
  output: 0,
  cached: 0,
  reasoning: 0,
};

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function requestKind(
  method: string | undefined,
  body: unknown,
): FetchKind {
  if ((method ?? "GET").toUpperCase() !== "POST") return "other";
  if (typeof body !== "string") return "other";
  const parsed = parseJson(body);
  if (!isObject(parsed)) return "other";
  return Array.isArray(parsed.tools) && parsed.tools.length > 0
    ? "main"
    : "side";
}

export function responsePayloads(text: string): Json[] {
  const whole = parseJson(text);
  if (Array.isArray(whole)) return whole.filter(isObject);
  if (isObject(whole)) return [whole];
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"))
    .map((line) => parseJson(line.slice("data:".length).trim()))
    .filter(isObject);
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function geminiUsage(payload: Json): TokenUsage | null {
  const meta = payload.usageMetadata;
  if (!isObject(meta)) return null;
  const reasoning = num(meta.thoughtsTokenCount);
  return {
    input: num(meta.promptTokenCount),
    output: num(meta.candidatesTokenCount) + reasoning,
    cached: num(meta.cachedContentTokenCount),
    reasoning,
  };
}

function openAiUsage(usage: Json): TokenUsage | null {
  if (!("prompt_tokens" in usage) && !("completion_tokens" in usage)) {
    return null;
  }
  const promptDetails = isObject(usage.prompt_tokens_details)
    ? usage.prompt_tokens_details
    : {};
  const completionDetails = isObject(usage.completion_tokens_details)
    ? usage.completion_tokens_details
    : {};
  return {
    input: num(usage.prompt_tokens),
    output: num(usage.completion_tokens),
    cached: num(promptDetails.cached_tokens),
    reasoning: num(completionDetails.reasoning_tokens),
  };
}

function anthropicUsage(usage: Json): TokenUsage | null {
  if (!("input_tokens" in usage) && !("output_tokens" in usage)) return null;
  const cached =
    num(usage.cache_read_input_tokens) + num(usage.cache_creation_input_tokens);
  return {
    input: num(usage.input_tokens) + cached,
    output: num(usage.output_tokens),
    cached: num(usage.cache_read_input_tokens),
    reasoning: 0,
  };
}

function camelUsage(usage: Json): TokenUsage | null {
  if (!("inputTokens" in usage) && !("outputTokens" in usage)) return null;
  const field = (value: unknown) =>
    isObject(value) ? num(value.total) : num(value);
  const input = usage.inputTokens;
  return {
    input: field(input),
    output: field(usage.outputTokens),
    cached: isObject(input)
      ? num(input.cacheRead)
      : num(usage.cachedInputTokens),
    reasoning: isObject(usage.outputTokens)
      ? num(usage.outputTokens.reasoning)
      : num(usage.reasoningTokens),
  };
}

function usageObjects(payload: Json): Json[] {
  const nested = [payload.usage, isObject(payload.message) ? payload.message.usage : undefined];
  return nested.filter(isObject);
}

function payloadUsage(payload: Json): TokenUsage | null {
  const gemini = geminiUsage(payload);
  if (gemini) return gemini;
  for (const usage of usageObjects(payload)) {
    const parsed =
      openAiUsage(usage) ?? anthropicUsage(usage) ?? camelUsage(usage);
    if (parsed) return parsed;
  }
  return null;
}

function maxUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    input: Math.max(a.input, b.input),
    output: Math.max(a.output, b.output),
    cached: Math.max(a.cached, b.cached),
    reasoning: Math.max(a.reasoning, b.reasoning),
  };
}

function text(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function payloadModel(payload: Json): string | null {
  const message = isObject(payload.message) ? payload.message : {};
  const response = isObject(payload.response) ? payload.response : {};
  return (
    text(payload.modelVersion) ??
    text(payload.model) ??
    text(message.model) ??
    text(payload.modelId) ??
    text(response.modelId)
  );
}

export function responseFacts(body: string): ResponseFacts {
  let servedModel: string | null = null;
  let usage = NO_TOKENS;
  for (const payload of responsePayloads(body)) {
    servedModel ??= payloadModel(payload);
    const found = payloadUsage(payload);
    if (found) usage = maxUsage(usage, found);
  }
  return { servedModel, usage };
}

export function addTokens(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cached: a.cached + b.cached,
    reasoning: a.reasoning + b.reasoning,
  };
}

export function sumTokens(usages: readonly TokenUsage[]): TokenUsage {
  return usages.reduce(addTokens, NO_TOKENS);
}
