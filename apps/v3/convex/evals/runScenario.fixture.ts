import { itemResolver } from "./catalogRefs.fixture";
import { configProblem, type EvalConfig } from "./config.fixture";
import {
  changeIds,
  observeTurn,
  seedHarness,
  sendTurn,
  sleep,
  startHarness,
} from "./evalHarness.fixture";
import type { FixtureData } from "./fixtureData.fixture";
import { gradeTurn } from "./grade.fixture";
import { shortError } from "./providerErrors.fixture";
import type { ProviderTraffic } from "./providerTraffic.fixture";
import {
  scenarioStatus,
  type RepResult,
  type ScenarioResult,
} from "./results.fixture";
import { seedPlan, type SeedPayload } from "./seedPlan.fixture";
import type { Scenario } from "./types.fixture";

type RepRun = Omit<RepResult, "attempts">;

interface RepContext {
  scenario: Scenario;
  payload: SeedPayload;
  fixture: FixtureData;
  config: EvalConfig;
  traffic: ProviderTraffic;
}

function turnLabel(scenario: Scenario, index: number, text: string): string {
  return scenario.turns.length > 1 ? `t${index + 1} ${text}` : text;
}

function providerError(traffic: ProviderTraffic, since: number, text: string) {
  const failures = traffic.failures.slice(since);
  return failures.length ? `${text} (${failures.at(-1)})` : text;
}

async function runRepOnce(context: RepContext): Promise<RepRun> {
  const { scenario, traffic, config } = context;
  const callsBefore = traffic.calls;
  const failuresBefore = traffic.failures.length;
  const run: RepRun = {
    status: "pass",
    reasons: [],
    tools: [],
    unrequestedWrites: 0,
    modelCalls: 0,
    latencyMs: 0,
  };
  try {
    const h = await startHarness();
    const seeded = await seedHarness(h, context.payload);
    const resolve = itemResolver(context.fixture.catalogItems, seeded.itemIds);
    for (const [index, turn] of scenario.turns.entries()) {
      if (config.turnGapMs) await sleep(config.turnGapMs);
      const before = await changeIds(h);
      const started = Date.now();
      const turnId = await sendTurn(h, turn.user);
      run.latencyMs += Date.now() - started;
      const record = await observeTurn(h, turnId, before, seeded.today);
      run.tools.push(record.observation.toolNames);
      if (record.failure !== null) {
        run.status = "error";
        run.reasons.push(
          turnLabel(
            scenario,
            index,
            providerError(traffic, failuresBefore, shortError(record.failure)),
          ),
        );
        break;
      }
      const grade = gradeTurn(turn.expect, record.observation, resolve);
      run.unrequestedWrites += grade.unrequestedWrites;
      run.reasons.push(
        ...grade.reasons.map((reason) => turnLabel(scenario, index, reason)),
      );
    }
    if (run.status === "pass" && run.reasons.length) run.status = "fail";
  } catch (error) {
    run.status = "error";
    run.reasons.push(
      providerError(traffic, failuresBefore, shortError(String(error))),
    );
  }
  run.modelCalls = traffic.calls - callsBefore;
  return run;
}

async function runRep(context: RepContext): Promise<RepResult> {
  const { config, traffic } = context;
  let attempts = 0;
  let modelCalls = 0;
  for (;;) {
    attempts++;
    traffic.retryAfterMs = undefined;
    const run = await runRepOnce(context);
    modelCalls += run.modelCalls;
    const retry =
      run.status === "error" &&
      attempts <= config.retries &&
      !traffic.dailyQuotaHit;
    if (!retry) return { ...run, modelCalls, attempts };
    await sleep(traffic.retryAfterMs ?? config.backoffMs * attempts);
  }
}

function skipped(scenario: Scenario, reason: string): ScenarioResult {
  return {
    id: scenario.id,
    series: scenario.series,
    title: scenario.title,
    status: "skip",
    note: reason,
    reps: [],
  };
}

export async function evaluateScenario(
  scenario: Scenario,
  fixture: FixtureData | null,
  config: EvalConfig,
  traffic: ProviderTraffic,
): Promise<ScenarioResult> {
  if (!fixture) return skipped(scenario, "EVAL_FIXTURE_DIR is not set");
  const problem = configProblem(config);
  if (problem) return skipped(scenario, problem);
  const plan = seedPlan(fixture, scenario);
  if (!plan.ok) return skipped(scenario, plan.reason);
  const base = { id: scenario.id, series: scenario.series, title: scenario.title };
  if (traffic.dailyQuotaHit) {
    return {
      ...base,
      status: "error",
      note: "daily provider quota exhausted before this scenario",
      reps: [],
    };
  }
  const reps: RepResult[] = [];
  const context = { scenario, payload: plan.payload, fixture, config, traffic };
  for (let rep = 0; rep < config.reps && !traffic.dailyQuotaHit; rep++) {
    reps.push(await runRep(context));
  }
  return { ...base, status: scenarioStatus(reps, config.reps), reps };
}
