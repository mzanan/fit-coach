import { readFile } from "node:fs/promises";
import path from "node:path";
import type { TestProject } from "vitest/node";
import {
  fixtureData,
  parseJsonl,
  PRIVATE_TABLES,
  SHARED_TABLES,
  type FixtureData,
  type FixtureDoc,
  type FixtureTable,
} from "./fixtureData.fixture";

declare module "vitest" {
  export interface ProvidedContext {
    evalFixture: FixtureData | null;
  }
}

async function readTable(dir: string, table: string): Promise<FixtureDoc[]> {
  try {
    return parseJsonl(
      await readFile(path.join(dir, table, "documents.jsonl"), "utf8"),
    );
  } catch {
    return [];
  }
}

async function loadFixture(
  fixtureDir: string,
  privateDir: string,
): Promise<FixtureData> {
  const entries = await Promise.all([
    ...SHARED_TABLES.map(
      async (table) => [table, await readTable(fixtureDir, table)] as const,
    ),
    ...PRIVATE_TABLES.map(
      async (table) => [table, await readTable(privateDir, table)] as const,
    ),
  ]);
  return fixtureData(
    Object.fromEntries(entries) as Record<FixtureTable, FixtureDoc[]>,
  );
}

export default async function setup(project: TestProject) {
  const fixtureDir = process.env.EVAL_FIXTURE_DIR;
  project.provide(
    "evalFixture",
    fixtureDir
      ? await loadFixture(fixtureDir, process.env.EVAL_MEMORY_DIR || fixtureDir)
      : null,
  );
}
