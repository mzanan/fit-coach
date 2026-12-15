import { aliasKey } from "@/lib/catalogMatch/matchTokens";
import { catalogEntry, findItem, missingItems } from "./catalogRefs.fixture";
import {
  isLive,
  ownFields,
  type FixtureData,
  type FixtureDoc,
} from "./fixtureData.fixture";
import type { Scenario, SeedMeal, SeedMemory } from "./types.fixture";

export interface SeedMealRow {
  itemKey?: string;
  dayOffset: number;
  fields: Record<string, unknown>;
}

export interface SeedPayload {
  profile: Record<string, unknown>;
  catalog: { key: string; fields: Record<string, unknown> }[];
  aliases: { itemKey: string; aliasNorm: string; source: string }[];
  memory: { path: string; content: string }[];
  rules: { key: string; value: string }[];
  meals: SeedMealRow[];
}

export type SeedPlan =
  | { ok: true; payload: SeedPayload }
  | { ok: false; reason: string };

const MEAL_COPY_SKIP = new Set([
  "logicalDay",
  "catalogItemId",
  "createdAt",
  "legacyId",
  "deletedAt",
]);

function stripped(doc: FixtureDoc, skip: ReadonlySet<string>) {
  return Object.fromEntries(
    Object.entries(ownFields(doc)).filter(([field]) => !skip.has(field)),
  );
}

function plannedMeal(
  catalog: readonly FixtureDoc[],
  meal: SeedMeal,
): SeedMealRow {
  const base = { category: meal.category, alcoholG: 0 };
  if (meal.item) {
    const item = findItem(catalog, meal.item);
    if (!item) throw new Error(`catalog item not in fixture: ${meal.item.name}`);
    const portions = meal.portions ?? 1;
    return {
      itemKey: item.key,
      dayOffset: meal.dayOffset,
      fields: {
        ...base,
        name: item.name,
        ...(item.place ? { place: item.place } : {}),
        ...(item.fatQuality ? { fatQuality: item.fatQuality } : {}),
        proteinG: item.proteinG * portions,
        fatG: item.fatG * portions,
        carbsG: item.carbsG * portions,
        alcoholG: item.alcoholG * portions,
      },
    };
  }
  return {
    dayOffset: meal.dayOffset,
    fields: { ...base, name: meal.name, ...meal.macros },
  };
}

function exportDayMeals(
  meals: readonly FixtureDoc[],
  logicalDay: string,
  dayOffset: number,
): SeedMealRow[] {
  return meals
    .filter((meal) => isLive(meal) && meal.logicalDay === logicalDay)
    .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
    .map((meal) => ({
      itemKey:
        typeof meal.catalogItemId === "string" ? meal.catalogItemId : undefined,
      dayOffset,
      fields: stripped(meal, MEAL_COPY_SKIP),
    }));
}

function memoryContent(
  files: readonly FixtureDoc[],
  seed: SeedMemory,
): string | null {
  const file = files.find((doc) => isLive(doc) && doc.path === seed.path);
  if (!file || typeof file.content !== "string") return null;
  const pattern = new RegExp(seed.linePattern, "i");
  const lines = file.content.split("\n");
  const matched = lines.filter((line) => pattern.test(line));
  if (!matched.length) return null;
  return [...lines.filter((line) => line.startsWith("# ")), ...matched].join(
    "\n",
  );
}

function activeRule(rules: readonly FixtureDoc[], key: string) {
  return rules.find(
    (rule) => isLive(rule) && rule.active === true && rule.key === key,
  );
}

export function seedPlan(fixture: FixtureData, scenario: Scenario): SeedPlan {
  if (!fixture.profile) return { ok: false, reason: "no profile in fixture" };
  const missing = missingItems(fixture.catalogItems, scenario);
  if (missing.length) {
    return {
      ok: false,
      reason: `catalog item not in fixture: ${missing.join(", ")}`,
    };
  }
  const seed = scenario.seed ?? {};
  const memory: SeedPayload["memory"] = [];
  for (const entry of seed.memory ?? []) {
    const content = memoryContent(fixture.memoryFiles, entry);
    if (content === null) {
      return {
        ok: false,
        reason: `memory line /${entry.linePattern}/ not in ${entry.path} (set EVAL_MEMORY_DIR to the original export)`,
      };
    }
    memory.push({ path: entry.path, content });
  }
  const rules: SeedPayload["rules"] = [];
  for (const key of seed.rules ?? []) {
    const rule = activeRule(fixture.userRules, key);
    if (!rule) return { ok: false, reason: `no active rule ${key}` };
    rules.push({ key, value: String(rule.value) });
  }
  const exportMeals = (seed.exportDays ?? []).map((day) =>
    exportDayMeals(fixture.meals, day.logicalDay, day.dayOffset),
  );
  const emptyDay = (seed.exportDays ?? []).find(
    (_day, index) => exportMeals[index].length === 0,
  );
  if (emptyDay) {
    return { ok: false, reason: `no meals on ${emptyDay.logicalDay} in fixture` };
  }
  const items = fixture.catalogItems.map(catalogEntry);
  const aliases = [
    ...fixture.catalogAliases.filter(isLive).map((alias) => ({
      itemKey: String(alias.itemId),
      aliasNorm: String(alias.aliasNorm),
      source: String(alias.source),
    })),
    ...(seed.aliases ?? []).map((alias) => ({
      itemKey: findItem(fixture.catalogItems, alias.item)?.key ?? "",
      aliasNorm: aliasKey(alias.term),
      source: "archive_successor",
    })),
  ];
  return {
    ok: true,
    payload: {
      profile: stripped(fixture.profile, new Set(["deletedAt"])),
      catalog: fixture.catalogItems.map((doc, index) => ({
        key: items[index].key,
        fields: ownFields(doc),
      })),
      aliases,
      memory,
      rules,
      meals: [
        ...(seed.meals ?? []).map((meal) =>
          plannedMeal(fixture.catalogItems, meal),
        ),
        ...exportMeals.flat(),
      ],
    },
  };
}
