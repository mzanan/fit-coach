import { mealNotes } from "./mealChecks.fixture";
import type { ItemResolver, TurnObservation } from "./observation.fixture";
import { traceNotes } from "./traceChecks.fixture";
import type { TurnExpectation } from "./types.fixture";
import { unrequestedCount, writeNotes } from "./writeChecks.fixture";

export interface TurnGrade {
  reasons: string[];
  unrequestedWrites: number;
}

export function gradeTurn(
  expect: TurnExpectation,
  observation: TurnObservation,
  resolve: ItemResolver,
): TurnGrade {
  return {
    reasons: [
      ...mealNotes(expect, observation, resolve),
      ...writeNotes(observation.today, expect, observation.changes),
      ...traceNotes(expect, observation.toolNames),
    ],
    unrequestedWrites: unrequestedCount(expect, observation.changes),
  };
}
