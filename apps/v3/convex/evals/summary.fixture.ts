import { sumTokens, type TokenUsage } from "./providerResponse.fixture";
import {
  passCount,
  scenarioReasons,
  type ScenarioResult,
  type ScenarioStatus,
} from "./results.fixture";
import {
  fetchTotals,
  runStats,
  scenarioTurns,
  type Percentiles,
  type RunStats,
} from "./runStats.fixture";

export interface RunSummary extends RunStats {
  provider: string;
  model: string;
  reasoningEffort: string;
  reps: number;
  startedAt: string;
  wallMs: number;
  modelCalls: number;
  counts: Record<ScenarioStatus, number>;
  baselineFails: number;
  scenarios: ScenarioResult[];
}

type SummaryMeta = Pick<
  RunSummary,
  | "provider"
  | "model"
  | "reasoningEffort"
  | "reps"
  | "startedAt"
  | "wallMs"
  | "scenarios"
>;

const STATUSES: ScenarioStatus[] = ["pass", "fail", "error", "skip"];

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function isBaselineMiss(result: ScenarioResult): boolean {
  return Boolean(result.baseline) && result.status !== "pass";
}

export function summarize(meta: SummaryMeta): RunSummary {
  const counts = Object.fromEntries(
    STATUSES.map((status) => [
      status,
      meta.scenarios.filter((scenario) => scenario.status === status).length,
    ]),
  ) as Record<ScenarioStatus, number>;
  const modelCalls = sum(
    meta.scenarios.flatMap((scenario) =>
      scenario.reps.map((rep) => rep.modelCalls),
    ),
  );
  return {
    ...meta,
    ...runStats(meta.scenarios),
    counts,
    baselineFails: meta.scenarios.filter(isBaselineMiss).length,
    modelCalls,
  };
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function seconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}

function average(values: number[]): string {
  return values.length ? (sum(values) / values.length).toFixed(1) : "-";
}

function tokenCell(tokens: TokenUsage): string {
  return `${tokens.input}/${tokens.output}/${tokens.cached}`;
}

function statusCell(result: ScenarioResult): string {
  return isBaselineMiss(result) ? `${result.status} (baseline)` : result.status;
}

function tallyText(tally: Record<string, number>): string {
  const entries = Object.entries(tally);
  return entries.length
    ? entries.map(([key, count]) => `${key} x${count}`).join(", ")
    : "none";
}

function scenarioRow(result: ScenarioResult): string {
  const reps = result.reps;
  const turns = scenarioTurns(result);
  const tools = [...new Set(reps.flatMap((rep) => rep.tools.flat()))];
  const fetches = fetchTotals(turns);
  const answerMs = turns.flatMap((turn) =>
    turn.answerMs === null ? [] : [turn.answerMs / 1000],
  );
  return [
    result.id,
    statusCell(result),
    reps.length ? `${passCount(result)}/${reps.length}` : "-",
    cell(scenarioReasons(result).join("; ")),
    cell(tools.join(", ")),
    String(sum(reps.map((rep) => rep.unrequestedWrites))),
    turns.length
      ? `${turns.filter((turn) => turn.answered).length}/${turns.length}`
      : "-",
    average(turns.map((turn) => turn.steps)),
    `${fetches.main}/${fetches.side}/${fetches.other}`,
    fetches.failed ? `${fetches.failed} (${tallyText(fetches.failedStatuses)})` : "0",
    average(answerMs),
    reps.length
      ? (sum(reps.map((rep) => rep.latencyMs)) / reps.length / 1000).toFixed(1)
      : "-",
    tokenCell(sumTokens(reps.map((rep) => rep.tokens))),
  ].join(" | ");
}

export function summaryLine(summary: RunSummary): string {
  const { counts } = summary;
  const baseline = summary.baselineFails
    ? ` (${summary.baselineFails} baseline)`
    : "";
  return `${summary.provider}/${summary.model} reps=${summary.reps}: ${counts.pass} pass, ${counts.fail} fail, ${counts.error} error${baseline}, ${counts.skip} skip; ${summary.modelCalls} model calls; ${(summary.wallMs / 1000).toFixed(0)} s wall`;
}

function percentileText(label: string, value: Percentiles | null): string {
  return value
    ? `${label} p50 ${seconds(value.p50Ms)} s, p95 ${seconds(value.p95Ms)} s (n=${value.n})`
    : `${label} no turns`;
}

function statLines(summary: RunSummary): string[] {
  const { tokens, fetches, turns } = summary;
  return [
    `- Requested model: ${summary.provider}/${summary.model}, effort ${summary.reasoningEffort}`,
    `- Served model (turns that reported it): ${tallyText(summary.servedModels)}`,
    `- Tokens: input ${tokens.input} (cached ${tokens.cached}), output ${tokens.output} (reasoning ${tokens.reasoning})`,
    `- Fetches: main ${fetches.main}, side ${fetches.side}, other ${fetches.other}; failed ${fetches.failed} (${tallyText(fetches.failedStatuses)}), injected ${fetches.injected}`,
    `- Turns with a reply or failure text: ${turns.answered}/${turns.total}`,
    `- Answer time: ${percentileText("read", summary.answerTime.read)}; ${percentileText("write", summary.answerTime.write)}`,
  ];
}

export function markdownReport(summary: RunSummary): string {
  return [
    `# Coach eval ${summary.startedAt}`,
    "",
    summaryLine(summary),
    "",
    ...statLines(summary),
    "",
    "Fetches = main/side/other. Tokens = input/output/cached, summed over reps. Answer s = turn endedAt - startedAt. Latency s = send to drained, per rep.",
    "",
    "| Scenario | pass^k | passes | Reasons | Tools | Unrequested writes | Answered | Avg steps | Fetches | Failed fetches | Avg answer s | Avg latency s | Tokens |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...summary.scenarios.map((result) => `| ${scenarioRow(result)} |`),
    "",
  ].join("\n");
}

function safeName(model: string): string {
  return model.replace(/[^a-zA-Z0-9.-]+/g, "_") || "unknown";
}

export function mostServedModel(
  servedModels: Record<string, number>,
): string | null {
  const ranked = Object.entries(servedModels).sort((a, b) => b[1] - a[1]);
  return ranked[0]?.[0] ?? null;
}

export function resultFileStem(
  startedAt: string,
  model: string,
  servedModels: Record<string, number> = {},
): string {
  const stamp = startedAt.replace(/[:.]/g, "-");
  const served = mostServedModel(servedModels);
  const label =
    served && served !== model
      ? `${safeName(model)}-served-${safeName(served)}`
      : safeName(model);
  return `${stamp}-${label}`;
}
