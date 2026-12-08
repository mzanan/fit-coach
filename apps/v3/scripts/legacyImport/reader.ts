import { Client } from "pg";
import {
  type LegacyColumns,
  quote,
  type Relation,
  resolveRelation,
} from "./legacyShape";
import type { LegacyUserRow } from "./rows";
import { SOURCES, type SourceTable } from "./sources";

function selectFrom(
  relation: Extract<Relation, { kind: "table" }>,
  where: string,
): string {
  return `SELECT ${relation.columns.join(", ")} FROM ${relation.sql} WHERE ${where}`;
}

export interface LegacyReader {
  findUser(email: string): Promise<LegacyUserRow[]>;
  scope(userId: string): void;
  all<Row>(spec: SourceTable<Row>, userId: string): Promise<Row[]>;
  pages<Row>(
    spec: SourceTable<Row>,
    userId: string,
    pageSize: number,
  ): AsyncGenerator<Row[]>;
  ids(spec: SourceTable<unknown>, userId: string): Promise<string[]>;
  count(spec: SourceTable<unknown>, userId: string): Promise<number>;
  query<Row>(text: string, values: unknown[]): Promise<Row[]>;
  close(): Promise<void>;
}

type Query = <Row>(text: string, values: unknown[]) => Promise<Row[]>;

async function readLegacyColumns(query: Query): Promise<LegacyColumns> {
  const rows = await query<{ table: string; column: string }>(
    `SELECT "table_name" AS "table", "column_name" AS "column"
    FROM information_schema.columns WHERE "table_schema" = 'public'`,
    [],
  );
  const columns = new Map<string, Set<string>>();
  for (const { table, column } of rows) {
    const set = columns.get(table) ?? new Set<string>();
    set.add(column);
    columns.set(table, set);
  }
  return columns;
}

export async function openLegacyReader(url: string): Promise<LegacyReader> {
  const client = new Client({ connectionString: url });
  await client.connect();
  let scopedUserId: string | null = null;
  const query: Query = async <Row>(text: string, values: unknown[]) => {
    await client.query("BEGIN READ ONLY");
    try {
      if (scopedUserId !== null) {
        await client.query(`SELECT set_config('app.user_id', $1, true)`, [
          scopedUserId,
        ]);
      }
      const { rows } = await client.query(text, values);
      await client.query("COMMIT");
      return rows as Row[];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  };
  const legacy = await readLegacyColumns(query);
  const relations = new Map(
    Object.values(SOURCES).map((spec) => [
      spec.table,
      resolveRelation(spec, legacy),
    ]),
  );
  const relationOf = (spec: SourceTable<unknown>) =>
    relations.get(spec.table) ?? resolveRelation(spec, legacy);
  return {
    findUser: (email) =>
      query<LegacyUserRow>(
        `SELECT "id", "email" FROM "user" WHERE lower("email") = lower($1)`,
        [email.trim()],
      ),
    scope(userId) {
      scopedUserId = userId;
    },
    async all<Row>(spec: SourceTable<Row>, userId: string) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return [];
      return query<Row>(
        `${selectFrom(relation, `"user_id" = $1`)} ORDER BY ${quote(spec.orderBy)}`,
        [userId],
      );
    },
    async *pages<Row>(
      spec: SourceTable<Row>,
      userId: string,
      pageSize: number,
    ) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return;
      let cursor: string | null = null;
      for (;;) {
        const where: string =
          cursor === null ? `"user_id" = $1` : `"user_id" = $1 AND "id" > $3`;
        const rows: Row[] = await query<Row>(
          `${selectFrom(relation, where)} ORDER BY "id" LIMIT $2`,
          cursor === null ? [userId, pageSize] : [userId, pageSize, cursor],
        );
        if (!rows.length) return;
        yield rows;
        if (rows.length < pageSize) return;
        cursor = String((rows[rows.length - 1] as { id?: unknown }).id);
      }
    },
    async ids(spec, userId) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return [];
      const rows = await query<{ id: string }>(
        `SELECT "id"::text AS "id" FROM ${relation.sql} WHERE "user_id" = $1`,
        [userId],
      );
      return rows.map((row) => row.id);
    },
    async count(spec, userId) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return 0;
      const [row] = await query<{ n: number }>(
        `SELECT count(*)::int AS "n" FROM ${relation.sql} WHERE "user_id" = $1`,
        [userId],
      );
      return row.n;
    },
    query,
    close: () => client.end(),
  };
}
