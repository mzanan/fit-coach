import { describe, expect, it } from "vitest";
import { resolveRelation } from "../scripts/legacyImport/legacyShape";
import { SOURCES } from "../scripts/legacyImport/sources";

function shape(tables: Record<string, readonly string[]>) {
  return new Map(
    Object.entries(tables).map(([table, columns]) => [table, new Set(columns)]),
  );
}

const FACT_COLUMNS = [
  "id",
  "user_id",
  "domain",
  "scope",
  "subject",
  "content",
  "review_on",
  "source",
  "created_at",
  "updated_at",
];

describe("resolveRelation", () => {
  it("reads a table that has every column as is", () => {
    const relation = resolveRelation(
      SOURCES.memoryFiles,
      shape({ memory_files: SOURCES.memoryFiles.columns }),
    );
    expect(relation).toEqual({
      kind: "table",
      sql: '"memory_files"',
      columns: SOURCES.memoryFiles.columns.map((column) => `"${column}"`),
    });
  });

  it("derives memory files from user_facts when memory_files is absent", () => {
    const relation = resolveRelation(
      SOURCES.memoryFiles,
      shape({ user_facts: FACT_COLUMNS }),
    );
    if (relation.kind !== "table") throw new Error("expected a table");
    expect(relation.sql).toContain('FROM "user_facts"');
    expect(relation.sql).toContain('md5("user_id"');
    expect(relation.sql.endsWith('AS "memory_files"')).toBe(true);
  });

  it("treats a missing catalog_aliases table as empty", () => {
    expect(resolveRelation(SOURCES.catalogAliases, shape({}))).toEqual({
      kind: "empty",
    });
  });

  it("selects NULL for a missing optional column", () => {
    const columns = SOURCES.coachMessages.columns.filter(
      (column) => column !== "tool_parts",
    );
    const relation = resolveRelation(
      SOURCES.coachMessages,
      shape({ coach_messages: columns }),
    );
    if (relation.kind !== "table") throw new Error("expected a table");
    expect(relation.columns).toContain('NULL AS "tool_parts"');
  });

  it("refuses a missing column the import does not expect", () => {
    const columns = SOURCES.meals.columns.filter(
      (column) => column !== "protein_g",
    );
    expect(() =>
      resolveRelation(SOURCES.meals, shape({ meals: columns })),
    ).toThrow(/no column protein_g/);
  });

  it("refuses a missing required table", () => {
    expect(() => resolveRelation(SOURCES.meals, shape({}))).toThrow(
      /no table meals/,
    );
  });
});
