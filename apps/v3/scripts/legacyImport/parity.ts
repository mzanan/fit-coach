import { createHash } from "node:crypto";
import type { ImportedTable } from "../../convex/legacyImport";
import { convexRows, type ConvexCall } from "./convexCli";
import { CHAT_TABLE, importedChatIds, readCoachHistory } from "./importChat";
import {
  compareParity,
  macrosByDay,
  memoryByLegacyId,
  setsByWorkout,
  type ConvexMeal,
  type ConvexWorkout,
  type DayMacros,
  type ParityRow,
  type ParitySnapshot,
} from "./paritySnapshot";
import { SOURCES, type LegacyReader } from "./reader";
import { IMPORTED_TABLES } from "./tables";
import type { UserPair } from "./users";

const LEGACY_LESS: ReadonlySet<ImportedTable> = new Set(["profiles"]);

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

async function neonSnapshot(
  reader: LegacyReader,
  userId: string,
): Promise<ParitySnapshot> {
  const counts: Record<string, number> = {};
  for (const table of IMPORTED_TABLES) {
    const [row] = await reader.query<{ n: number }>(
      `SELECT count(*)::int AS "n" FROM "${SOURCES[table].table}" WHERE "user_id" = $1`,
      [userId],
    );
    counts[table] = row.n;
  }
  const [children] = await reader.query<{
    components: number;
    exercises: number;
    sets: number;
  }>(
    `SELECT
      (SELECT count(*)::int FROM "catalog_components" WHERE "user_id" = $1) AS "components",
      (SELECT count(*)::int FROM "workout_exercises" WHERE "user_id" = $1) AS "exercises",
      (SELECT count(*)::int FROM "workout_sets" WHERE "user_id" = $1) AS "sets"`,
    [userId],
  );
  counts["catalogItems.components"] = children.components;
  counts["workouts.exercises"] = children.exercises;
  counts["workouts.sets"] = children.sets;
  counts[CHAT_TABLE] = (
    await readCoachHistory(reader, userId)
  ).legacyIds.length;

  const days = await reader.query<DayMacros & { day: string }>(
    `SELECT "logical_day" AS "day", count(*)::int AS "meals",
      coalesce(sum("protein_g"), 0)::float8 AS "proteinG",
      coalesce(sum("fat_g"), 0)::float8 AS "fatG",
      coalesce(sum("carbs_g"), 0)::float8 AS "carbsG",
      coalesce(sum("alcohol_g"), 0)::float8 AS "alcoholG"
    FROM "meals" WHERE "user_id" = $1 GROUP BY "logical_day"`,
    [userId],
  );
  const workouts = await reader.query<{ id: string; sets: number }>(
    `SELECT w."id", count(s."id")::int AS "sets"
    FROM "workouts" w
    LEFT JOIN "workout_exercises" e ON e."workout_id" = w."id"
    LEFT JOIN "workout_sets" s ON s."exercise_id" = e."id"
    WHERE w."user_id" = $1 GROUP BY w."id"`,
    [userId],
  );
  const memory = await reader.query<{
    id: string;
    path: string;
    content: string;
  }>(
    `SELECT "id", "path", "content" FROM "memory_files" WHERE "user_id" = $1`,
    [userId],
  );
  return {
    counts,
    macrosByDay: new Map(days.map(({ day, ...macros }) => [day, macros])),
    setsByWorkout: new Map(workouts.map((row) => [row.id, row.sets])),
    memoryByLegacyId: memoryByLegacyId(
      memory.map((row) => ({
        legacyId: row.id,
        path: row.path,
        hash: sha256(row.content),
      })),
    ),
  };
}

async function convexSnapshot(
  call: ConvexCall,
  userId: string,
): Promise<ParitySnapshot> {
  const counts: Record<string, number> = {};
  for (const table of IMPORTED_TABLES) {
    if (
      table === "catalogItems" ||
      table === "workouts" ||
      table === "meals" ||
      table === "memoryFiles"
    )
      continue;
    const rows = await convexRows<{ legacyId?: string }>(call, {
      userId,
      table,
      fields: ["legacyId"],
    });
    counts[table] = LEGACY_LESS.has(table)
      ? rows.length
      : rows.filter((row) => row.legacyId !== undefined).length;
  }
  const items = (
    await convexRows<{ legacyId?: string; components: unknown[] }>(
      call,
      {
        userId,
        table: "catalogItems",
        fields: ["legacyId", "components"],
      },
      200,
    )
  ).filter((row) => row.legacyId !== undefined);
  counts.catalogItems = items.length;
  counts["catalogItems.components"] = items.reduce(
    (sum, row) => sum + row.components.length,
    0,
  );

  const workouts = (
    await convexRows<ConvexWorkout>(
      call,
      { userId, table: "workouts", fields: ["legacyId", "exercises"] },
      100,
    )
  ).filter((row) => row.legacyId !== undefined);
  counts.workouts = workouts.length;
  counts["workouts.exercises"] = workouts.reduce(
    (sum, row) => sum + row.exercises.length,
    0,
  );
  counts["workouts.sets"] = workouts.reduce(
    (sum, row) =>
      sum + row.exercises.reduce((inner, e) => inner + e.sets.length, 0),
    0,
  );

  const meals = await convexRows<ConvexMeal>(call, {
    userId,
    table: "meals",
    fields: [
      "legacyId",
      "logicalDay",
      "proteinG",
      "fatG",
      "carbsG",
      "alcoholG",
    ],
  });
  counts.meals = meals.filter((row) => row.legacyId !== undefined).length;

  const memory = (
    await convexRows<{ legacyId?: string; path: string; content: string }>(
      call,
      {
        userId,
        table: "memoryFiles",
        fields: ["legacyId", "path", "content"],
      },
      20,
    )
  ).filter((row) => row.legacyId !== undefined);
  counts.memoryFiles = memory.length;
  counts[CHAT_TABLE] = (await importedChatIds(call, userId)).size;

  return {
    counts,
    macrosByDay: macrosByDay(meals),
    setsByWorkout: setsByWorkout(workouts),
    memoryByLegacyId: memoryByLegacyId(
      memory.map((row) => ({
        legacyId: row.legacyId,
        path: row.path,
        hash: sha256(row.content),
      })),
    ),
  };
}

function printParity(log: (line: string) => void, rows: ParityRow[]): void {
  const shown = rows.filter((row) => row.check === "rows" || !row.ok);
  const header = ["check", "key", "neon", "convex", "status"];
  const lines = shown.map((row) => [
    row.check,
    row.key,
    row.neon,
    row.convex,
    row.ok ? "ok" : "DIFF",
  ]);
  const widths = header.map((title, column) =>
    Math.max(title.length, ...lines.map((line) => line[column].length)),
  );
  const format = (cells: string[]) =>
    cells.map((cell, column) => cell.padEnd(widths[column])).join("  ");
  log(format(header));
  for (const line of lines) log(format(line));
  for (const check of ["macros", "sets", "memory"]) {
    const group = rows.filter((row) => row.check === check);
    log(
      `${check}: ${group.length} compared, ${group.filter((row) => !row.ok).length} different`,
    );
  }
}

export async function checkParity(
  reader: LegacyReader,
  call: ConvexCall,
  users: UserPair,
  log: (line: string) => void,
): Promise<boolean> {
  const rows = compareParity(
    await neonSnapshot(reader, users.legacyUserId),
    await convexSnapshot(call, users.userId),
  );
  printParity(log, rows);
  return rows.every((row) => row.ok);
}
