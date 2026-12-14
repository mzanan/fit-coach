export interface EvalConfig {
  provider: string;
  model: string;
  hasKey: boolean;
  reps: number;
  only: string[];
  retries: number;
  backoffMs: number;
  turnGapMs: number;
}

type Env = Record<string, string | undefined>;

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function readEvalConfig(env: Env): EvalConfig {
  return {
    provider: env.EVAL_PROVIDER ?? "",
    model: env.EVAL_MODEL ?? "",
    hasKey: Boolean(env.EVAL_API_KEY),
    reps: Math.max(1, positiveInt(env.EVAL_REPS, 3)),
    only: (env.EVAL_ONLY ?? "")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean),
    retries: positiveInt(env.EVAL_RETRIES, 2),
    backoffMs: positiveInt(env.EVAL_BACKOFF_MS, 30_000),
    turnGapMs: positiveInt(env.EVAL_TURN_GAP_MS, 0),
  };
}

export function configProblem(config: EvalConfig): string | null {
  if (!config.provider || !config.model) {
    return "EVAL_PROVIDER and EVAL_MODEL are required";
  }
  if (!config.hasKey) return "EVAL_API_KEY is not set";
  return null;
}
