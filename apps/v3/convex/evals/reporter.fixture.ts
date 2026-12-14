import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Reporter, TestModule, Vitest } from "vitest/node";
import { readEvalConfig } from "./config.fixture";
import type { ScenarioResult } from "./results.fixture";
import {
  markdownReport,
  resultFileStem,
  summarize,
  summaryLine,
} from "./summary.fixture";

const RESULTS_DIR = "evals-results";

function resultsOf(testModules: ReadonlyArray<TestModule>): ScenarioResult[] {
  return testModules.flatMap((testModule) =>
    [...testModule.children.allTests()].flatMap((testCase) => {
      const result = testCase.meta().evalResult;
      return result ? [result] : [];
    }),
  );
}

export default class EvalReporter implements Reporter {
  private root = process.cwd();
  private startedAt = new Date();

  onInit(vitest: Vitest) {
    this.root = vitest.config.root;
    this.startedAt = new Date();
  }

  async onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    const scenarios = resultsOf(testModules);
    if (!scenarios.length) return;
    const startedAt = this.startedAt.toISOString();
    const config = readEvalConfig(process.env);
    const summary = summarize({
      provider: config.provider,
      model: config.model,
      reasoningEffort: config.reasoningEffort,
      reps: config.reps,
      startedAt,
      wallMs: Date.now() - this.startedAt.getTime(),
      scenarios,
    });
    const dir = path.join(this.root, RESULTS_DIR);
    const stem = path.join(dir, resultFileStem(startedAt, summary.model, summary.servedModels));
    const markdown = markdownReport(summary);
    await mkdir(dir, { recursive: true });
    await writeFile(`${stem}.json`, `${JSON.stringify(summary, null, 2)}\n`);
    await writeFile(`${stem}.md`, markdown);
    process.stdout.write(
      `\n${markdown}\n${summaryLine(summary)}\nResults: ${stem}.json\n`,
    );
  }
}
