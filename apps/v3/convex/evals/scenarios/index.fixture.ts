import type { Scenario } from "../types.fixture";
import { D_SCENARIOS } from "./dBreakfast.fixture";
import { J1_SCENARIOS } from "./j1CatalogMeal.fixture";
import { J2_SCENARIOS } from "./j2OffCatalog.fixture";
import { J3_SCENARIOS } from "./j3Corrections.fixture";
import { J4_SCENARIOS } from "./j4OtherLogs.fixture";
import { J5_SCENARIOS } from "./j5Reads.fixture";
import { J6_SCENARIOS } from "./j6Memory.fixture";
import { J9_SCENARIOS } from "./j9Negatives.fixture";
import { LIVE_SCENARIOS } from "./liveCases.fixture";
import { R_SCENARIOS } from "./rRespond.fixture";

export const SCENARIOS: Scenario[] = [
  ...D_SCENARIOS,
  ...J1_SCENARIOS,
  ...J2_SCENARIOS,
  ...J3_SCENARIOS,
  ...J4_SCENARIOS,
  ...J5_SCENARIOS,
  ...J6_SCENARIOS,
  ...J9_SCENARIOS,
  ...LIVE_SCENARIOS,
  ...R_SCENARIOS,
];

export function selectScenarios(only: readonly string[]): Scenario[] {
  if (!only.length) return SCENARIOS;
  return SCENARIOS.filter((scenario) =>
    only.some((term) => scenario.id === term || scenario.id.startsWith(term)),
  );
}
