import { itemResolver } from "./catalogRefs.fixture";
import { configProblem, type EvalConfig } from "./config.fixture";
import {
  changeIds,
  observeTurn,
  seedHarness,
  sendTurn,
  sleep,
  startHarness,
  stopDuringFirstStep,
} from "./evalHarness.fixture";
import type { FixtureData } from "./fixtureData.fixture";
import { gradeTurn } from "./grade.fixture";
import { shortError } from "./providerErrors.fixture";
import { addTokens, NO_TOKENS, sumTokens } from "./providerResponse.fixture";
import type { ProviderTraffic } from "./providerTraffic.fixture";
import {
  scenarioStatus,
  type RepResult,
  type ScenarioResult,
} from "./results.fixture";
import { seedPlan, type SeedPayload } from "./seedPlan.fixture";
import { replyNotes, turnMetrics } from "./turnMetrics.fixture";
import type { Scenario } from "./types.fixture";

type RepRun = Omit<RepResult, "attempts" | "retriedFailures">;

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

function hasFaults(scenario: Scenario): boolean {
  return (scenario.faults?.length ?? 0) > 0;
}

async function runRepOnce(context: RepContext): Promise<RepRun> {
  const { scenario, traffic, config } = context;
  const callsBefore = traffic.calls;
  const recordsBefore = traffic.records.length;
  const failuresBefore = traffic.failures.length;
  const run: RepRun = {
    status: "pass",
    reasons: [],
    tools: [],
    unrequestedWrites: 0,
    modelCalls: 0,
    latencyMs: 0,
    turns: [],
    tokens: NO_TOKENS,
  };
  traffic.arm(scenario.faults ?? []);
  try {
    const h = await startHarness();
    const seeded = await seedHarness(h, context.payload);
    const resolve = itemResolver(context.fixture.catalogItems, seeded.itemIds);
    for (const [index, turn] of scenario.turns.entries()) {
      if (config.turnGapMs) await sleep(config.turnGapMs);
      const before = await changeIds(h);
      const fetchMark = traffic.records.length;
      const started = Date.now();
      let sent = false;
      const stopping =
        turn.stopAfterMs === undefined
          ? null
          : stopDuringFirstStep(
              h,
              traffic,
              fetchMark,
              turn.stopAfterMs,
              () => sent,
            );
      const turnId = await sendTurn(h, turn.user);
      sent = true;
      const stopMark = stopping ? await stopping : null;
      run.latencyMs += Date.now() - started;
      const record = await observeTurn(h, turnId, before, seeded.today);
      await traffic.settle();
      const metrics = turnMetrics(
        turn.expect,
        record,
        traffic.records.slice(fetchMark),
        stopMark === null ? null : traffic.records.slice(stopMark),
      );
      if (stopping && stopMark === null) {
        run.reasons.push(
          turnLabel(scenario, index, "stop never sent: no main call started"),
        );
      }
      run.turns.push(metrics);
      run.tools.push(record.observation.toolNames);
      const graded = turn.expect.expectFailure || hasFaults(scenario);
      if (record.failure !== null && !graded) {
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
        ...[...replyNotes(turn.expect, metrics), ...grade.reasons].map(
          (reason) => turnLabel(scenario, index, reason),
        ),
      );
    }
    if (run.status === "pass" && run.reasons.length) run.status = "fail";
  } catch (error) {
    run.status = "error";
    run.reasons.push(
      providerError(traffic, failuresBefore, shortError(String(error))),
    );
  }
  traffic.disarm();
  await traffic.settle();
  run.modelCalls = traffic.calls - callsBefore;
  run.tokens = sumTokens(
    traffic.records.slice(recordsBefore).map((record) => record.usage),
  );
  return run;
}

async function runRep(context: RepContext): Promise<RepResult> {
  const { config, traffic } = context;
  let attempts = 0;
  let modelCalls = 0;
  let tokens = NO_TOKENS;
  const retriedFailures: string[] = [];
  for (;;) {
    attempts++;
    traffic.retryAfterMs = undefined;
    const failuresBefore = traffic.failures.length;
    const run = await runRepOnce(context);
    modelCalls += run.modelCalls;
    tokens = addTokens(tokens, run.tokens);
    const providerFailed = traffic.failures.length > failuresBefore;
    const retry =
      run.status === "error" &&
      providerFailed &&
      attempts <= config.retries &&
      !traffic.dailyQuotaHit &&
      !hasFaults(context.scenario);
    if (!retry) {
      return { ...run, modelCalls, tokens, attempts, retriedFailures };
    }
    retriedFailures.push(...run.reasons);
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
  if (scenario.providers && !scenario.providers.includes(config.provider)) {
    return skipped(scenario, `runs only on ${scenario.providers.join(", ")}`);
  }
  const plan = seedPlan(fixture, scenario);
  if (!plan.ok) return skipped(scenario, plan.reason);
  const base = {
    id: scenario.id,
    series: scenario.series,
    title: scenario.title,
    baseline: scenario.baseline,
  };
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
