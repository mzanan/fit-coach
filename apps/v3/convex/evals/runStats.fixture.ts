import { sumTokens, type TokenUsage } from "./providerResponse.fixture";
import type {
  ScenarioResult,
  TurnKind,
  TurnMetrics,
} from "./results.fixture";

export interface Percentiles {
  n: number;
  p50Ms: number;
  p95Ms: number;
}

export interface FetchTotals {
  main: number;
  side: number;
  other: number;
  failed: number;
  injected: number;
  failedStatuses: Record<string, number>;
}

export interface RunStats {
  tokens: TokenUsage;
  servedModels: Record<string, number>;
  fetches: FetchTotals;
  turns: { total: number; answered: number };
  answerTime: Record<TurnKind, Percentiles | null>;
}

function tally(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function nearestRank(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
}

export function percentiles(values: readonly number[]): Percentiles | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    p50Ms: nearestRank(sorted, 0.5),
    p95Ms: nearestRank(sorted, 0.95),
  };
}

export function scenarioTurns(result: ScenarioResult): TurnMetrics[] {
  return result.reps.flatMap((rep) => rep.turns);
}

function answerTimes(turns: readonly TurnMetrics[], kind: TurnKind): number[] {
  return turns.flatMap((turn) =>
    turn.kind === kind && turn.answerMs !== null ? [turn.answerMs] : [],
  );
}

export function fetchTotals(turns: readonly TurnMetrics[]): FetchTotals {
  const of = (pick: (turn: TurnMetrics) => number) => sum(turns.map(pick));
  return {
    main: of((turn) => turn.fetches.main),
    side: of((turn) => turn.fetches.side),
    other: of((turn) => turn.fetches.other),
    failed: of((turn) => turn.fetches.failed),
    injected: of((turn) => turn.fetches.injected),
    failedStatuses: tally(
      turns.flatMap((turn) => turn.fetches.failedStatuses.map(String)),
    ),
  };
}

export function runStats(scenarios: readonly ScenarioResult[]): RunStats {
  const turns = scenarios.flatMap(scenarioTurns);
  const reps = scenarios.flatMap((scenario) => scenario.reps);
  return {
    tokens: sumTokens(reps.map((rep) => rep.tokens)),
    servedModels: tally(turns.flatMap((turn) => turn.servedModels)),
    fetches: fetchTotals(turns),
    turns: {
      total: turns.length,
      answered: turns.filter((turn) => turn.answered).length,
    },
    answerTime: {
      read: percentiles(answerTimes(turns, "read")),
      write: percentiles(answerTimes(turns, "write")),
    },
  };
}
