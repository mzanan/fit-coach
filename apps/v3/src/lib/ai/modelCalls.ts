import {
  generateObject,
  generateText,
  NoObjectGeneratedError,
  type LanguageModelUsage,
} from "ai";
import type { ZodType } from "zod";

import {
  gatewayReasoning,
  googleThinkingBudget,
  plainOptions,
  resolveModel,
  structuredOptions,
  type ModelRef,
} from "@/lib/ai/models";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface UsageTotals {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export type CallTelemetry = Record<string, unknown>;

export function addUsage(
  totals: UsageTotals,
  usage: LanguageModelUsage | undefined,
): void {
  if (!usage) return;
  if (usage.inputTokens != null) {
    totals.inputTokens = (totals.inputTokens ?? 0) + usage.inputTokens;
  }
  if (usage.outputTokens != null) {
    totals.outputTokens = (totals.outputTokens ?? 0) + usage.outputTokens;
  }
  if (usage.totalTokens != null) {
    totals.totalTokens = (totals.totalTokens ?? 0) + usage.totalTokens;
  }
}

function split(messages: ChatMessage[]): {
  instructions: string | undefined;
  turns: { role: "user" | "assistant"; content: string }[];
} {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content);
  const turns = messages.filter(
    (message): message is { role: "user" | "assistant"; content: string } =>
      message.role !== "system",
  );
  return {
    instructions: system.length ? system.join("\n\n") : undefined,
    turns,
  };
}

export async function chatText(
  ref: ModelRef,
  messages: ChatMessage[],
  maxTokens: number,
  signal?: AbortSignal,
  telemetry: CallTelemetry = {},
): Promise<string> {
  const { instructions, turns } = split(messages);
  const { text } = await generateText({
    model: resolveModel(ref),
    instructions,
    messages: turns,
    maxOutputTokens: maxTokens + googleThinkingBudget(ref),
    providerOptions: plainOptions(ref),
    reasoning: gatewayReasoning(ref),
    ...telemetry,
    abortSignal: signal,
  });
  return text.trim();
}

function unwrapJson({ text }: { text: string }): string | null {
  const stripped = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  const sliced = stripped.slice(start, end + 1);
  return sliced === text ? null : sliced;
}

export async function chatJson<T>(
  ref: ModelRef,
  messages: ChatMessage[],
  maxTokens: number,
  options: {
    signal?: AbortSignal;
    schema?: ZodType<T>;
    routeOnly?: string[];
    telemetry?: CallTelemetry;
  } = {},
): Promise<T> {
  const { instructions, turns } = split(messages);
  const model = resolveModel(
    options.routeOnly ? { ...ref, routeOnly: options.routeOnly } : ref,
  );
  const attempt = () =>
    generateObject({
      model,
      instructions,
      messages: turns,
      maxOutputTokens: maxTokens,
      providerOptions: structuredOptions(ref),
      reasoning: gatewayReasoning(ref),
      ...options.telemetry,
      abortSignal: options.signal,
      output: "no-schema",
      repairText: async (repair) => unwrapJson(repair),
    });
  const validate = (object: unknown): T => {
    if (!options.schema) return object as T;
    const parsed = options.schema.safeParse(object);
    if (!parsed.success) throw parsed.error;
    return parsed.data;
  };
  try {
    const { object } = await attempt();
    return validate(object);
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error) && !error.text) {
      const { object } = await attempt();
      return validate(object);
    }
    throw error;
  }
}
