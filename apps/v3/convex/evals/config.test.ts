import { describe, expect, it } from "vitest";
import { readEvalConfig } from "./config.fixture";

describe("readEvalConfig", () => {
  it("uses the defaults when a setting is absent", () => {
    const config = readEvalConfig({});
    expect([config.reps, config.retries, config.turnGapMs]).toEqual([3, 2, 0]);
  });

  it("refuses a setting that is not a whole number in range", () => {
    for (const reps of ["abc", "-1", "0", "1.5"]) {
      expect(() => readEvalConfig({ EVAL_REPS: reps })).toThrow(/EVAL_REPS/);
    }
    expect(() => readEvalConfig({ EVAL_RETRIES: "-2" })).toThrow(
      /EVAL_RETRIES/,
    );
  });

  it("reads valid settings", () => {
    expect(readEvalConfig({ EVAL_REPS: "5", EVAL_RETRIES: "0" })).toMatchObject(
      {
        reps: 5,
        retries: 0,
      },
    );
  });
});
