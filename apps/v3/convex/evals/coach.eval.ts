import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { readEvalConfig } from "./config.fixture";
import {
  trackProviderTraffic,
  type ProviderTraffic,
} from "./providerTraffic.fixture";
import { scenarioReasons, type ScenarioResult } from "./results.fixture";
import { evaluateScenario } from "./runScenario.fixture";
import { selectScenarios } from "./scenarios/index.fixture";

declare module "vitest" {
  interface TaskMeta {
    evalResult?: ScenarioResult;
  }
}

vi.mock("../model/modelRef", () => ({
  loadModelRef: vi.fn(async () => ({
    provider: process.env.EVAL_PROVIDER,
    model: process.env.EVAL_MODEL,
    apiKey: process.env.EVAL_API_KEY,
    reasoningEffort: process.env.EVAL_REASONING_EFFORT ?? "low",
  })),
}));

const config = readEvalConfig(process.env);
const fixture = inject("evalFixture");
let traffic: ProviderTraffic;

beforeAll(() => {
  traffic = trackProviderTraffic();
});

afterAll(() => {
  traffic.restore();
});

describe.sequential("coach eval", () => {
  for (const scenario of selectScenarios(config.only)) {
    it(scenario.id, async ({ task, skip }) => {
      const result = await evaluateScenario(scenario, fixture, config, traffic);
      task.meta.evalResult = result;
      if (result.status === "skip") skip(result.note);
      if (result.baseline) return;
      expect(result.status, scenarioReasons(result).join("; ")).toBe("pass");
    });
  }
});
