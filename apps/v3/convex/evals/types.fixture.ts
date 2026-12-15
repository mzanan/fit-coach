import type { MealCategoryKey } from "@/lib/constants";

export type Series =
  | "J1"
  | "J2"
  | "J3"
  | "J4"
  | "J5"
  | "J6"
  | "J9"
  | "L"
  | "D"
  | "R";

export type GradedTable =
  | "meals"
  | "workouts"
  | "fatigueLogs"
  | "bodyMeasurements"
  | "bodyScans"
  | "days"
  | "userRules"
  | "plans"
  | "profiles"
  | "catalogItems"
  | "routineVersions"
  | "routineExercises"
  | "routineSlots";

export interface ItemRef {
  name: string;
  place?: string;
}

export interface MacroBounds {
  proteinG?: number;
  fatG?: number;
  carbsG?: number;
  alcoholG?: number;
}

export interface MealExpectation {
  item?: ItemRef | ItemRef[];
  namePattern?: string;
  forbidNamePattern?: string;
  estimated?: boolean;
  portions?: number;
  category?: MealCategoryKey;
  macros?: MacroBounds;
  tolerance?: number;
  minMacros?: MacroBounds;
  maxMacros?: MacroBounds;
}

export interface DayMeals {
  dayOffset: number;
  rows: MealExpectation[];
}

export interface RowCount {
  dayOffset?: number;
  category?: MealCategoryKey;
  namePattern?: string;
  count: number;
}

export interface ForbiddenMeal {
  namePattern?: string;
  minAddedCarbsG?: number;
  label: string;
}

export interface ValueCheck {
  table: GradedTable;
  field: string;
  equals: number | string;
  dayOffset?: number;
}

export interface TotalsCheck {
  dayOffset?: number;
  min?: MacroBounds;
  max?: MacroBounds;
}

export interface TurnExpectation {
  meals?: MealExpectation[];
  mealsOn?: DayMeals[];
  mealsAnyOf?: MealExpectation[];
  counts?: RowCount[];
  forbidMeals?: ForbiddenMeal[];
  totals?: TotalsCheck;
  memory?: "write" | "none";
  required?: GradedTable[];
  allowed?: GradedTable[];
  values?: ValueCheck[];
  noWrite?: boolean;
  tools?: string[];
  anyTool?: string[];
  forbidTools?: string[];
  expectFailure?: boolean;
  outcome?: string;
  maxFetches?: number;
  maxMainFetches?: number;
  maxSideFetches?: number;
  maxFailedFetches?: number;
  maxAnswerMs?: number;
  maxSteps?: number;
  maxMainFetchesAfterStop?: number;
}

export interface ScenarioTurn {
  user: string;
  stopAfterMs?: number;
  expect: TurnExpectation;
}

export interface SeedMeal {
  item?: ItemRef;
  name?: string;
  macros?: Required<Omit<MacroBounds, "alcoholG">> & MacroBounds;
  category: MealCategoryKey;
  dayOffset: number;
  portions?: number;
}

export interface SeedExportDay {
  logicalDay: string;
  dayOffset: number;
}

export interface SeedAlias {
  term: string;
  item: ItemRef;
}

export interface SeedMemory {
  path: string;
  linePattern: string;
}

export interface ScenarioSeed {
  meals?: SeedMeal[];
  exportDays?: SeedExportDay[];
  aliases?: SeedAlias[];
  memory?: SeedMemory[];
  rules?: string[];
}

export interface FaultSpec {
  match: "main" | "side";
  status: number;
  body: string;
  times?: number;
  bodyPattern?: string;
  contentType?: string;
}

export interface Scenario {
  id: string;
  series: Series;
  title: string;
  seed?: ScenarioSeed;
  faults?: FaultSpec[];
  providers?: string[];
  baseline?: string;
  turns: ScenarioTurn[];
}
