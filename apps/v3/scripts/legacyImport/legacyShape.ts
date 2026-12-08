import type { SourceTable } from "./sources";

export type LegacyColumns = ReadonlyMap<string, ReadonlySet<string>>;

const OPTIONAL_TABLES: ReadonlySet<string> = new Set(["catalog_aliases"]);

const OPTIONAL_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  coach_messages: ["tool_parts"],
};

const MEMORY_FROM_FACTS = `(
  SELECT md5("user_id" || ':' || "path") AS "id", "user_id", "path",
    "title" || E'\\n' || string_agg("line", E'\\n' ORDER BY "subject") AS "content",
    min("created_at") AS "created_at", max("updated_at") AS "updated_at"
  FROM (
    SELECT "user_id", "subject", "created_at", "updated_at",
      '/memories/' || CASE WHEN "scope" LIKE 'location:%' THEN split_part(substr("scope", 10), ':', 1) || '/' ELSE '' END || "domain" || '.md' AS "path",
      CASE "domain"
        WHEN 'diet' THEN '# Diet: defaults, preferences and limits'
        WHEN 'restaurants' THEN '# Restaurants: where to eat and what to avoid'
        WHEN 'training' THEN '# Training: gym, schedule and routine'
        WHEN 'measurements' THEN '# Measurements: how and when to measure'
        WHEN 'health' THEN '# Health: conditions and supplements'
        WHEN 'lifestyle' THEN '# Lifestyle: steps, sleep and daily habits'
        WHEN 'context' THEN '# Context: who the user is'
        ELSE '# ' || "domain"
      END AS "title",
      '- ' || to_char("updated_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD') || ': ' || regexp_replace("content", '\\s+', ' ', 'g')
        || CASE WHEN "review_on" IS NOT NULL THEN ' (review on ' || "review_on" || ')' ELSE '' END AS "line"
    FROM "user_facts"
  ) AS "facts"
  GROUP BY "user_id", "path", "title"
)`;

const DERIVED: Readonly<
  Record<string, { from: string; sql: string; columns: readonly string[] }>
> = {
  memory_files: {
    from: "user_facts",
    sql: MEMORY_FROM_FACTS,
    columns: ["id", "user_id", "path", "content", "created_at", "updated_at"],
  },
};

export type Relation =
  | { kind: "table"; sql: string; columns: readonly string[] }
  | { kind: "empty" };

export function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function fromTable(
  spec: SourceTable<unknown>,
  present: ReadonlySet<string>,
): Relation {
  const optional = OPTIONAL_COLUMNS[spec.table] ?? [];
  const missing = spec.columns.filter((column) => !present.has(column));
  const unexpected = missing.filter((column) => !optional.includes(column));
  if (unexpected.length) {
    throw new Error(
      `Legacy table ${spec.table} has no column ${unexpected.join(", ")}; the import does not know this schema.`,
    );
  }
  return {
    kind: "table",
    sql: quote(spec.table),
    columns: spec.columns.map((column) =>
      missing.includes(column) ? `NULL AS ${quote(column)}` : quote(column),
    ),
  };
}

export function resolveRelation(
  spec: SourceTable<unknown>,
  legacy: LegacyColumns,
): Relation {
  const present = legacy.get(spec.table);
  if (present) return fromTable(spec, present);
  const derived = DERIVED[spec.table];
  if (derived && legacy.has(derived.from)) {
    const unknown = spec.columns.filter(
      (column) => !derived.columns.includes(column),
    );
    if (unknown.length) {
      throw new Error(
        `Derived ${spec.table} has no column ${unknown.join(", ")}.`,
      );
    }
    return {
      kind: "table",
      sql: `${derived.sql} AS ${quote(spec.table)}`,
      columns: spec.columns.map(quote),
    };
  }
  if (OPTIONAL_TABLES.has(spec.table)) return { kind: "empty" };
  throw new Error(
    `Legacy database has no table ${spec.table}; the import does not know this schema.`,
  );
}
