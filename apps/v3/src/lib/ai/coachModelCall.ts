import {
  coachMaxOutputTokens,
  gatewayReasoning,
  reasoningOptions,
  resolveModel,
  type ModelRef,
} from "@/lib/ai/models";

export function coachModelCall(ref: ModelRef, routeOnly: string[] | undefined) {
  return {
    model: resolveModel(routeOnly ? { ...ref, routeOnly } : ref),
    providerOptions: reasoningOptions(ref),
    reasoning: gatewayReasoning(ref),
    maxOutputTokens: coachMaxOutputTokens(ref),
  };
}
