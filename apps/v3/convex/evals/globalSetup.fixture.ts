import { readFile, stat } from "node:fs/promises";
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
import { configProblem, readEvalConfig } from "./config.fixture";

declare module "vitest" {
  export interface ProvidedContext {
    evalFixture: FixtureData | null;
  }
}

function isMissingFile(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

async function readTable(dir: string, table: string): Promise<FixtureDoc[]> {
  const file = path.join(dir, table, "documents.jsonl");
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw error;
  }
  try {
    return parseJsonl(text);
  } catch (error) {
    throw new Error(`${file} is not valid jsonl: ${String(error)}`);
  }
}

async function requireDir(name: string, dir: string): Promise<void> {
  const info = await stat(dir).catch(() => null);
  if (!info?.isDirectory()) throw new Error(`${name} is not a folder: ${dir}`);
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
  const problem = configProblem(readEvalConfig(process.env));
  if (problem) throw new Error(problem);
  const fixtureDir = process.env.EVAL_FIXTURE_DIR;
  if (!fixtureDir) throw new Error("EVAL_FIXTURE_DIR is not set");
  const memoryDir = process.env.EVAL_MEMORY_DIR || fixtureDir;
  await requireDir("EVAL_FIXTURE_DIR", fixtureDir);
  await requireDir("EVAL_MEMORY_DIR", memoryDir);
  project.provide("evalFixture", await loadFixture(fixtureDir, memoryDir));
}
