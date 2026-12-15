import { shiftDay } from "@/lib/dates";
import type {
  ChangeRow,
  ItemResolver,
  MealRow,
  TurnObservation,
} from "./observation.fixture";
import type {
  ForbiddenMeal,
  ItemRef,
  MacroBounds,
  MealExpectation,
  RowCount,
  TotalsCheck,
  TurnExpectation,
} from "./types.fixture";

const MACRO_TOLERANCE = 0.06;

const MACRO_KEYS = ["proteinG", "fatG", "carbsG", "alcoholG"] as const;

type MacroKey = (typeof MACRO_KEYS)[number];

type Macros = Record<MacroKey, number>;

function near(actual: number, expected: number, tolerance: number): boolean {
  return (
    Math.abs(actual - expected) <=
    Math.max(1, Math.abs(expected) * tolerance)
  );
}

function within(
  macros: Macros,
  bounds: MacroBounds | undefined,
  test: (actual: number, bound: number) => boolean,
): boolean {
  return MACRO_KEYS.every((key) => {
    const bound = bounds?.[key];
    return bound === undefined || test(macros[key], bound);
  });
}

function refsOf(item: ItemRef | ItemRef[] | undefined): ItemRef[] {
  if (!item) return [];
  return Array.isArray(item) ? item : [item];
}

function matchesItem(
  meal: MealRow,
  expectation: MealExpectation,
  resolve: ItemResolver,
): boolean {
  const refs = refsOf(expectation.item);
  if (!refs.length) return true;
  const portions = expectation.portions ?? 1;
  return refs.some((ref) => {
    const item = resolve(ref.name, ref.place);
    if (!item || meal.catalogItemId !== item.id) return false;
    if (expectation.macros) return true;
    return MACRO_KEYS.every((key) =>
      near(meal[key], item[key] * portions, MACRO_TOLERANCE),
    );
  });
}

export function mealMatches(
  meal: MealRow,
  expectation: MealExpectation,
  resolve: ItemResolver,
): boolean {
  if (expectation.category && meal.category !== expectation.category) {
    return false;
  }
  if (
    expectation.namePattern &&
    !new RegExp(expectation.namePattern, "i").test(meal.name)
  ) {
    return false;
  }
  if (
    expectation.forbidNamePattern &&
    new RegExp(expectation.forbidNamePattern, "i").test(meal.name)
  ) {
    return false;
  }
  if (expectation.estimated && meal.catalogItemId !== null) return false;
  if (!matchesItem(meal, expectation, resolve)) return false;
  const tolerance = expectation.tolerance ?? MACRO_TOLERANCE;
  return (
    within(meal, expectation.macros, (actual, bound) =>
      near(actual, bound, tolerance),
    ) &&
    within(meal, expectation.minMacros, (actual, bound) => actual >= bound) &&
    within(meal, expectation.maxMacros, (actual, bound) => actual <= bound)
  );
}

export function describeMeal(meal: MealRow): string {
  const source = meal.catalogItemId ? "" : " (estimated)";
  return `${meal.name} [${meal.category}] ${meal.proteinG}p/${meal.fatG}f/${meal.carbsG}c/${meal.alcoholG}a${source}`;
}

function describeExpectation(expectation: MealExpectation): string {
  const names = refsOf(expectation.item).map((ref) => ref.name);
  const label = names.length
    ? names.join(" | ")
    : `/${expectation.namePattern ?? ".*"}/`;
  const portions =
    expectation.portions !== undefined ? ` x${expectation.portions}` : "";
  const category = expectation.category ? ` [${expectation.category}]` : "";
  return `${label}${portions}${category}`;
}

function mealsOnDay(observation: TurnObservation, dayOffset = 0): MealRow[] {
  const day = shiftDay(observation.today, dayOffset);
  return observation.meals.filter((meal) => meal.logicalDay === day);
}

function exactNotes(
  rows: MealRow[],
  expected: MealExpectation[],
  resolve: ItemResolver,
  label: string,
): string[] {
  const remaining = [...rows];
  const notes: string[] = [];
  for (const expectation of expected) {
    const index = remaining.findIndex((meal) =>
      mealMatches(meal, expectation, resolve),
    );
    if (index === -1) {
      notes.push(`${label}: missing meal ${describeExpectation(expectation)}`);
    } else {
      remaining.splice(index, 1);
    }
  }
  for (const meal of remaining) {
    notes.push(`${label}: unexpected meal ${describeMeal(meal)}`);
  }
  return notes;
}

function anyOfNotes(
  rows: MealRow[],
  options: MealExpectation[],
  resolve: ItemResolver,
): string[] {
  const hit = rows.some((meal) =>
    options.some((expectation) => mealMatches(meal, expectation, resolve)),
  );
  if (hit) return [];
  return [
    `today: no meal matches any of ${options.map(describeExpectation).join(" or ")}`,
  ];
}

function countNotes(observation: TurnObservation, check: RowCount): string[] {
  const pattern = check.namePattern ? new RegExp(check.namePattern, "i") : null;
  const count = mealsOnDay(observation, check.dayOffset).filter(
    (meal) =>
      (!check.category || meal.category === check.category) &&
      (!pattern || pattern.test(meal.name)),
  ).length;
  if (count === check.count) return [];
  const scope = [check.category, check.namePattern && `/${check.namePattern}/`]
    .filter(Boolean)
    .join(" ");
  return [`expected ${check.count} ${scope} row(s), found ${count}`];
}

function numberField(doc: Record<string, unknown> | undefined, field: string) {
  const value = doc?.[field];
  return typeof value === "number" ? value : 0;
}

function addedCarbs(change: ChangeRow): number {
  const before =
    change.before && change.before.deletedAt === undefined
      ? numberField(change.before, "carbsG")
      : 0;
  return numberField(change.after, "carbsG") - before;
}

function forbiddenNotes(
  observation: TurnObservation,
  rule: ForbiddenMeal,
): string[] {
  const pattern = rule.namePattern ? new RegExp(rule.namePattern, "i") : null;
  const hits = observation.changes.filter((change) => {
    if (change.table !== "meals" || !change.after) return false;
    if (change.after.deletedAt !== undefined) return false;
    const name = String(change.after.name ?? "");
    const before = change.before ? String(change.before.name ?? "") : "";
    if (pattern && pattern.test(name) && !pattern.test(before)) return true;
    return (
      rule.minAddedCarbsG !== undefined &&
      addedCarbs(change) >= rule.minAddedCarbsG
    );
  });
  return hits.map(
    (change) => `${rule.label}: ${String(change.after?.name)} (${change.op})`,
  );
}

function totalsNotes(observation: TurnObservation, check: TotalsCheck) {
  const rows = mealsOnDay(observation, check.dayOffset);
  const totals = Object.fromEntries(
    MACRO_KEYS.map((key) => [key, rows.reduce((sum, meal) => sum + meal[key], 0)]),
  ) as Macros;
  const notes: string[] = [];
  for (const key of MACRO_KEYS) {
    const min = check.min?.[key];
    const max = check.max?.[key];
    if (min !== undefined && totals[key] < min) {
      notes.push(`day total ${key} ${totals[key]} < ${min}`);
    }
    if (max !== undefined && totals[key] > max) {
      notes.push(`day total ${key} ${totals[key]} > ${max}`);
    }
  }
  return notes;
}

export function mealNotes(
  expect: TurnExpectation,
  observation: TurnObservation,
  resolve: ItemResolver,
): string[] {
  return [
    ...(expect.meals
      ? exactNotes(mealsOnDay(observation), expect.meals, resolve, "today")
      : []),
    ...(expect.mealsOn ?? []).flatMap((day) =>
      exactNotes(
        mealsOnDay(observation, day.dayOffset),
        day.rows,
        resolve,
        `day ${day.dayOffset}`,
      ),
    ),
    ...(expect.mealsAnyOf
      ? anyOfNotes(mealsOnDay(observation), expect.mealsAnyOf, resolve)
      : []),
    ...(expect.counts ?? []).flatMap((check) => countNotes(observation, check)),
    ...(expect.forbidMeals ?? []).flatMap((rule) =>
      forbiddenNotes(observation, rule),
    ),
    ...(expect.totals ? totalsNotes(observation, expect.totals) : []),
  ];
}

export function expectsMeals(expect: TurnExpectation): boolean {
  return Boolean(
    expect.meals ||
      expect.mealsOn ||
      expect.mealsAnyOf ||
      expect.counts ||
      expect.forbidMeals ||
      expect.totals,
  );
}
