import type { TokenUsage } from "./providerResponse.fixture";
import type { LastStep } from "./traceChecks.fixture";
import type { Series } from "./types.fixture";

export type RepStatus = "pass" | "fail" | "error";

export type ScenarioStatus = RepStatus | "skip";

export type TurnKind = "read" | "write";

export interface FetchCounts {
  main: number;
  side: number;
  other: number;
  ok: number;
  failed: number;
  injected: number;
  failedStatuses: (number | "network")[];
}

export interface TurnMetrics {
  kind: TurnKind;
  answered: boolean;
  outcome: string | null;
  failure: string | null;
  answerMs: number | null;
  steps: number;
  lastStep: LastStep;
  fetches: FetchCounts;
  mainFetchesAfterStop: number | null;
  tokens: TokenUsage;
  servedModels: string[];
}

export interface RepResult {
  status: RepStatus;
  reasons: string[];
  tools: string[][];
  unrequestedWrites: number;
  modelCalls: number;
  latencyMs: number;
  attempts: number;
  retriedFailures: string[];
  turns: TurnMetrics[];
  tokens: TokenUsage;
}

export interface ScenarioResult {
  id: string;
  series: Series;
  title: string;
  status: ScenarioStatus;
  baseline?: string;
  note?: string;
  reps: RepResult[];
}

export function scenarioStatus(reps: RepResult[], wanted: number): RepStatus {
  if (reps.some((rep) => rep.status === "fail")) return "fail";
  if (reps.length < wanted || reps.some((rep) => rep.status === "error")) {
    return "error";
  }
  return "pass";
}

export function passCount(result: ScenarioResult): number {
  return result.reps.filter((rep) => rep.status === "pass").length;
}

export function scenarioReasons(result: ScenarioResult): string[] {
  if (result.note) return [result.note];
  const reasons = result.reps.flatMap((rep, index) =>
    [
      ...rep.retriedFailures.map((failure) => `retried after: ${failure}`),
      ...rep.reasons,
    ].map((reason) =>
      result.reps.length > 1 ? `r${index + 1} ${reason}` : reason,
    ),
  );
  return [...new Set(reasons)];
}
