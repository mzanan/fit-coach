import { isLive, type FixtureDoc } from "./fixtureData.fixture";
import type { ItemResolver } from "./observation.fixture";
import type { ItemRef, Scenario, TurnExpectation } from "./types.fixture";

export interface CatalogEntry {
  key: string;
  name: string;
  place: string | null;
  proteinG: number;
  fatG: number;
  carbsG: number;
  alcoholG: number;
  fatQuality: string | null;
  archived: boolean;
}

function numberOf(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function stringOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function catalogEntry(doc: FixtureDoc): CatalogEntry {
  return {
    key: doc._id,
    name: String(doc.name),
    place: stringOf(doc.place),
    proteinG: numberOf(doc.proteinG),
    fatG: numberOf(doc.fatG),
    carbsG: numberOf(doc.carbsG),
    alcoholG: numberOf(doc.alcoholG),
    fatQuality: stringOf(doc.fatQuality),
    archived: doc.archived === true,
  };
}

export function findItem(
  catalog: readonly FixtureDoc[],
  ref: ItemRef,
): CatalogEntry | undefined {
  const matches = catalog
    .filter(isLive)
    .map(catalogEntry)
    .filter(
      (entry) =>
        entry.name === ref.name &&
        (ref.place === undefined || entry.place === ref.place),
    );
  return matches.find((entry) => !entry.archived) ?? matches[0];
}

function refsOf(value: ItemRef | ItemRef[] | undefined): ItemRef[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function expectationRefs(expect: TurnExpectation): ItemRef[] {
  const rows = [
    ...(expect.meals ?? []),
    ...(expect.mealsAnyOf ?? []),
    ...(expect.mealsOn ?? []).flatMap((day) => day.rows),
  ];
  return rows.flatMap((row) => refsOf(row.item));
}

export function scenarioRefs(scenario: Scenario): ItemRef[] {
  const seed = scenario.seed;
  return [
    ...(seed?.meals ?? []).flatMap((meal) => refsOf(meal.item)),
    ...(seed?.aliases ?? []).map((alias) => alias.item),
    ...scenario.turns.flatMap((turn) => expectationRefs(turn.expect)),
  ];
}

export function missingItems(
  catalog: readonly FixtureDoc[],
  scenario: Scenario,
): string[] {
  const missing = scenarioRefs(scenario)
    .filter((ref) => !findItem(catalog, ref))
    .map((ref) => (ref.place ? `${ref.name} @ ${ref.place}` : ref.name));
  return [...new Set(missing)];
}

export function itemResolver(
  catalog: readonly FixtureDoc[],
  itemIds: Record<string, string>,
): ItemResolver {
  return (name, place) => {
    const entry = findItem(catalog, { name, place });
    const id = entry ? itemIds[entry.key] : undefined;
    if (!entry || !id) return undefined;
    return {
      id,
      proteinG: entry.proteinG,
      fatG: entry.fatG,
      carbsG: entry.carbsG,
      alcoholG: entry.alcoholG,
    };
  };
}
