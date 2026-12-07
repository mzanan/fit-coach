import type { AiProvider, ReasoningEffort } from "@/lib/ai/options";

export interface AiCredentialView {
  provider: AiProvider;
  model: string;
  reasoningEffort: ReasoningEffort;
}

export interface AiSetupView {
  active: AiCredentialView | null;
  saved: AiCredentialView[];
}

export interface AiActionResult {
  error?: string;
}

export type StructuredSupport =
  | { status: "none" }
  | {
      status: "ok" | "unsupported" | "unknown";
      provider: AiProvider;
      model: string;
    };
