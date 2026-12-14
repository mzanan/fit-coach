export type FixtureDoc = Record<string, unknown> & { _id: string };

export interface FixtureData {
  profile: FixtureDoc | null;
  catalogItems: FixtureDoc[];
  catalogAliases: FixtureDoc[];
  meals: FixtureDoc[];
  memoryFiles: FixtureDoc[];
  userRules: FixtureDoc[];
}

export const SHARED_TABLES = [
  "profiles",
  "catalogItems",
  "catalogAliases",
  "meals",
] as const;

export const PRIVATE_TABLES = ["memoryFiles", "userRules"] as const;

export type FixtureTable =
  | (typeof SHARED_TABLES)[number]
  | (typeof PRIVATE_TABLES)[number];

export function parseJsonl(text: string): FixtureDoc[] {
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as FixtureDoc);
}

export function isLive(doc: FixtureDoc): boolean {
  return doc.deletedAt === undefined || doc.deletedAt === null;
}

export function fixtureData(
  tables: Record<FixtureTable, FixtureDoc[]>,
): FixtureData {
  return {
    profile: tables.profiles.find(isLive) ?? null,
    catalogItems: tables.catalogItems,
    catalogAliases: tables.catalogAliases,
    meals: tables.meals,
    memoryFiles: tables.memoryFiles,
    userRules: tables.userRules,
  };
}

export function ownFields(doc: FixtureDoc): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(doc).filter(
      ([field]) => !field.startsWith("_") && field !== "userId",
    ),
  );
}
