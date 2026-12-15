import {
  AI_PROVIDERS,
  isAiProvider,
  isReasoningEffort,
  REASONING_EFFORTS,
} from "@/lib/ai/options";

export interface EvalConfig {
  provider: string;
  model: string;
  reasoningEffort: string;
  hasKey: boolean;
  reps: number;
  only: string[];
  retries: number;
  backoffMs: number;
  turnGapMs: number;
}

type Env = Record<string, string | undefined>;

function intSetting(
  env: Env,
  name: string,
  fallback: number,
  min: number,
): number {
  const value = env[name];
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new Error(
      `${name} must be an integer of at least ${min}, got "${value}"`,
    );
  }
  return parsed;
}

export function readEvalConfig(env: Env): EvalConfig {
  return {
    provider: env.EVAL_PROVIDER ?? "",
    model: env.EVAL_MODEL ?? "",
    reasoningEffort: env.EVAL_REASONING_EFFORT ?? "low",
    hasKey: Boolean(env.EVAL_API_KEY),
    reps: intSetting(env, "EVAL_REPS", 3, 1),
    only: (env.EVAL_ONLY ?? "")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean),
    retries: intSetting(env, "EVAL_RETRIES", 2, 0),
    backoffMs: intSetting(env, "EVAL_BACKOFF_MS", 30_000, 0),
    turnGapMs: intSetting(env, "EVAL_TURN_GAP_MS", 0, 0),
  };
}

export function configProblem(config: EvalConfig): string | null {
  if (!config.provider || !config.model) {
    return "EVAL_PROVIDER and EVAL_MODEL are required";
  }
  if (!isAiProvider(config.provider)) {
    return `EVAL_PROVIDER must be one of ${AI_PROVIDERS.join(", ")}`;
  }
  if (!isReasoningEffort(config.reasoningEffort)) {
    return `EVAL_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(", ")}`;
  }
  if (!config.hasKey) return "EVAL_API_KEY is not set";
  return null;
}
