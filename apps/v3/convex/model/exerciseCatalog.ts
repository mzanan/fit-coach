import type { WithoutSystemFields } from "convex/server";
import {
  EXERCISE_EQUIPMENT_KNOWN,
  EXERCISE_EQUIPMENT_OTHER,
} from "@/lib/constants";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseWriter, QueryCtx } from "../_generated/server";

export const EXERCISE_SEARCH_PAGE_SIZE = 20;

export type ExerciseCatalogDoc = Doc<"exerciseCatalog">;

export type ExerciseOption = Pick<
  ExerciseCatalogDoc,
  "_id" | "name" | "gifPath" | "equipment" | "target"
>;

export interface ExerciseSearchParams {
  query?: string;
  target?: string;
  equipment?: string;
  offset?: number;
}

export interface ExerciseSearchResult {
  items: ExerciseOption[];
  hasMore: boolean;
  total: number;
}

export interface ResolvedExercise {
  catalogId: Id<"exerciseCatalog"> | null;
  name: string;
}

export type ExerciseResolver = (
  name: string,
  catalogRef?: string | null,
) => Promise<ResolvedExercise>;

const KNOWN_EQUIPMENT: ReadonlySet<string> = new Set(EXERCISE_EQUIPMENT_KNOWN);

function byText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function byNameThenExternalId(
  a: ExerciseCatalogDoc,
  b: ExerciseCatalogDoc,
): number {
  return byText(a.name, b.name) || byText(a.externalId, b.externalId);
}

function nameRank(name: string, query: string): number {
  const lower = name.toLowerCase();
  if (lower.startsWith(query)) return 0;
  if (lower.includes(` ${query}`)) return 1;
  if (lower.includes(query)) return 2;
  return 3;
}

function matchesQuery(doc: ExerciseCatalogDoc, query: string): boolean {
  return [doc.name, doc.target, doc.equipment].some((field) =>
    field?.toLowerCase().includes(query),
  );
}

function matchesEquipment(doc: ExerciseCatalogDoc, equipment: string): boolean {
  if (equipment === EXERCISE_EQUIPMENT_OTHER) {
    return doc.equipment === undefined || !KNOWN_EQUIPMENT.has(doc.equipment);
  }
  return doc.equipment === equipment;
}

function toOption(doc: ExerciseCatalogDoc): ExerciseOption {
  return {
    _id: doc._id,
    name: doc.name,
    gifPath: doc.gifPath,
    equipment: doc.equipment,
    target: doc.target,
  };
}

export function searchExercises(
  docs: readonly ExerciseCatalogDoc[],
  { query, target, equipment, offset = 0 }: ExerciseSearchParams,
): ExerciseSearchResult {
  const q = (query ?? "").trim().toLowerCase();
  const matches = docs.filter(
    (doc) =>
      (q === "" || matchesQuery(doc, q)) &&
      (!target || doc.target === target) &&
      (!equipment || matchesEquipment(doc, equipment)),
  );
  const ordered = [...matches].sort(
    (a, b) =>
      (q === "" ? 0 : nameRank(a.name, q) - nameRank(b.name, q)) ||
      byNameThenExternalId(a, b),
  );
  const page = ordered.slice(offset, offset + EXERCISE_SEARCH_PAGE_SIZE + 1);
  return {
    items: page.slice(0, EXERCISE_SEARCH_PAGE_SIZE).map(toOption),
    hasMore: page.length > EXERCISE_SEARCH_PAGE_SIZE,
    total: matches.length,
  };
}

export function findExerciseByName(
  docs: readonly ExerciseCatalogDoc[],
  name: string,
): ExerciseCatalogDoc | null {
  const value = name.trim().toLowerCase();
  if (value === "") return null;
  const found = docs
    .filter((doc) => doc.name.toLowerCase() === value)
    .sort((a, b) => byText(a.externalId, b.externalId));
  return found[0] ?? null;
}

export async function loadExerciseCatalog(
  ctx: QueryCtx,
): Promise<ExerciseCatalogDoc[]> {
  return await ctx.db.query("exerciseCatalog").collect();
}

async function findByRef(
  ctx: QueryCtx,
  catalogRef: string,
): Promise<ExerciseCatalogDoc | null> {
  const id = ctx.db.normalizeId("exerciseCatalog", catalogRef);
  if (id) return await ctx.db.get("exerciseCatalog", id);
  return await ctx.db
    .query("exerciseCatalog")
    .withIndex("by_externalId", (q) => q.eq("externalId", catalogRef))
    .first();
}

export function exerciseResolver(ctx: QueryCtx): ExerciseResolver {
  let catalog: Promise<ExerciseCatalogDoc[]> | null = null;
  return async (name, catalogRef) => {
    const trimmed = name.trim();
    if (catalogRef) {
      const byRef = await findByRef(ctx, catalogRef);
      if (byRef) return { catalogId: byRef._id, name: byRef.name };
    }
    catalog ??= loadExerciseCatalog(ctx);
    const byName = findExerciseByName(await catalog, trimmed);
    if (byName) return { catalogId: byName._id, name: byName.name };
    return { catalogId: null, name: trimmed };
  };
}

export interface DatasetExercise {
  id: string;
  name: string;
  category?: string;
  body_part?: string;
  equipment?: string;
  target?: string;
  muscle_group?: string;
  secondary_muscles?: string[];
  gif_url: string;
}

export type ExerciseRow = WithoutSystemFields<ExerciseCatalogDoc>;

export function datasetRow(entry: DatasetExercise): ExerciseRow {
  return {
    externalId: entry.id,
    name: entry.name,
    category: entry.category,
    bodyPart: entry.body_part,
    equipment: entry.equipment,
    target: entry.target,
    muscleGroup: entry.muscle_group,
    secondaryMuscles: entry.secondary_muscles
      ? JSON.stringify(entry.secondary_muscles)
      : undefined,
    gifPath: entry.gif_url,
  };
}

export async function upsertExerciseRows(
  db: DatabaseWriter,
  rows: readonly ExerciseRow[],
): Promise<{ inserted: number; updated: number }> {
  let inserted = 0;
  let updated = 0;
  for (const row of rows) {
    const existing = await db
      .query("exerciseCatalog")
      .withIndex("by_externalId", (q) => q.eq("externalId", row.externalId))
      .first();
    if (existing) {
      await db.replace("exerciseCatalog", existing._id, row);
      updated += 1;
    } else {
      await db.insert("exerciseCatalog", row);
      inserted += 1;
    }
  }
  return { inserted, updated };
}
