import {
  passCount,
  scenarioReasons,
  type ScenarioResult,
  type ScenarioStatus,
} from "./results.fixture";

export interface RunSummary {
  provider: string;
  model: string;
  reps: number;
  startedAt: string;
  wallMs: number;
  modelCalls: number;
  counts: Record<ScenarioStatus, number>;
  scenarios: ScenarioResult[];
}

const STATUSES: ScenarioStatus[] = ["pass", "fail", "error", "skip"];

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function summarize(
  meta: Omit<RunSummary, "counts" | "modelCalls">,
): RunSummary {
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
  return { ...meta, counts, modelCalls };
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function scenarioRow(result: ScenarioResult): string {
  const reps = result.reps;
  const tools = [...new Set(reps.flatMap((rep) => rep.tools.flat()))];
  const latency = reps.length
    ? (sum(reps.map((rep) => rep.latencyMs)) / reps.length / 1000).toFixed(1)
    : "-";
  return [
    result.id,
    result.status,
    reps.length ? `${passCount(result)}/${reps.length}` : "-",
    cell(scenarioReasons(result).join("; ")),
    cell(tools.join(", ")),
    String(sum(reps.map((rep) => rep.unrequestedWrites))),
    String(sum(reps.map((rep) => rep.modelCalls))),
    latency,
  ].join(" | ");
}

export function summaryLine(summary: RunSummary): string {
  const { counts } = summary;
  return `${summary.provider}/${summary.model} reps=${summary.reps}: ${counts.pass} pass, ${counts.fail} fail, ${counts.error} error, ${counts.skip} skip; ${summary.modelCalls} model calls; ${(summary.wallMs / 1000).toFixed(0)} s wall`;
}

export function markdownReport(summary: RunSummary): string {
  return [
    `# Coach eval ${summary.startedAt}`,
    "",
    summaryLine(summary),
    "",
    "| Scenario | pass^k | passes | Reasons | Tools | Unrequested writes | Model calls | Avg latency s |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...summary.scenarios.map((result) => `| ${scenarioRow(result)} |`),
    "",
  ].join("\n");
}

export function resultFileStem(startedAt: string, model: string): string {
  const stamp = startedAt.replace(/[:.]/g, "-");
  const safeModel = model.replace(/[^a-zA-Z0-9.-]+/g, "_") || "unknown";
  return `${stamp}-${safeModel}`;
}
