import { WRITE_TOOLS } from "@/lib/constants";
import type { TurnRecord } from "./evalHarness.fixture";
import { sumTokens } from "./providerResponse.fixture";
import type { FetchRecord } from "./providerTraffic.fixture";
import type {
  FetchCounts,
  TurnKind,
  TurnMetrics,
} from "./results.fixture";
import type { TurnExpectation } from "./types.fixture";

const WRITE_TOOL_NAMES = new Set<string>(WRITE_TOOLS);

function isFailedFetch(record: FetchRecord): boolean {
  return record.status === "network" || record.status >= 400;
}

export function turnKind(expect: TurnExpectation): TurnKind {
  if (expect.noWrite) return "read";
  const declaresRows = [
    expect.meals,
    expect.mealsOn,
    expect.mealsAnyOf,
    expect.counts,
    expect.required,
    expect.values,
  ].some((list) => (list?.length ?? 0) > 0);
  const namesWriteTool = [...(expect.tools ?? []), ...(expect.anyTool ?? [])].some(
    (tool) => WRITE_TOOL_NAMES.has(tool),
  );
  return declaresRows || namesWriteTool || expect.memory === "write"
    ? "write"
    : "read";
}

export function fetchCounts(records: readonly FetchRecord[]): FetchCounts {
  const failed = records.filter(isFailedFetch);
  return {
    main: records.filter((record) => record.kind === "main").length,
    side: records.filter((record) => record.kind === "side").length,
    other: records.filter((record) => record.kind === "other").length,
    ok: records.length - failed.length,
    failed: failed.length,
    injected: records.filter((record) => record.injected).length,
    failedStatuses: failed.map((record) => record.status),
  };
}

export function servedModelsOf(records: readonly FetchRecord[]): string[] {
  return [
    ...new Set(
      records.flatMap((record) =>
        record.servedModel ? [record.servedModel] : [],
      ),
    ),
  ];
}

export function turnMetrics(
  expect: TurnExpectation,
  record: TurnRecord,
  records: readonly FetchRecord[],
  afterStop: readonly FetchRecord[] | null = null,
): TurnMetrics {
  return {
    kind: turnKind(expect),
    answered: record.shownText.trim().length > 0,
    outcome: record.state.outcome,
    failure: record.state.failure,
    answerMs: record.state.answerMs,
    steps: record.steps,
    lastStep: record.lastStep,
    fetches: fetchCounts(records),
    mainFetchesAfterStop: afterStop
      ? afterStop.filter((entry) => entry.kind === "main").length
      : null,
    tokens: sumTokens(records.map((entry) => entry.usage)),
    servedModels: servedModelsOf(records),
  };
}

function overBudget(
  label: string,
  actual: number | null,
  max: number | undefined,
): string[] {
  if (max === undefined || actual === null || actual <= max) return [];
  return [`${label} ${actual} > ${max}`];
}

function outcomeNotes(
  expect: TurnExpectation,
  metrics: TurnMetrics,
): string[] {
  const notes: string[] = [];
  if (!metrics.answered) {
    notes.push(
      `no answer (outcome ${metrics.outcome ?? "none"}, last step ${metrics.lastStep})`,
    );
  }
  if (expect.expectFailure && metrics.outcome === "answered") {
    notes.push("expected a failure, the turn answered");
  }
  if (expect.outcome && metrics.outcome !== expect.outcome) {
    notes.push(`outcome ${metrics.outcome ?? "none"}, expected ${expect.outcome}`);
  }
  if (!expect.expectFailure && metrics.outcome && metrics.outcome !== "answered") {
    notes.push(
      `turn ${metrics.outcome}${metrics.failure ? `: ${metrics.failure}` : ""}`,
    );
  }
  return notes;
}

export function replyNotes(
  expect: TurnExpectation,
  metrics: TurnMetrics,
): string[] {
  const { fetches } = metrics;
  const total = fetches.main + fetches.side + fetches.other;
  return [
    ...outcomeNotes(expect, metrics),
    ...overBudget("fetches", total, expect.maxFetches),
    ...overBudget("main fetches", fetches.main, expect.maxMainFetches),
    ...overBudget("side fetches", fetches.side, expect.maxSideFetches),
    ...overBudget("failed fetches", fetches.failed, expect.maxFailedFetches),
    ...overBudget("answer ms", metrics.answerMs, expect.maxAnswerMs),
    ...overBudget("steps", metrics.steps, expect.maxSteps),
    ...overBudget(
      "main fetches after stop",
      metrics.mainFetchesAfterStop,
      expect.maxMainFetchesAfterStop,
    ),
  ];
}
