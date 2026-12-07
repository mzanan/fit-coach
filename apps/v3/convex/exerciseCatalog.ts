import { v } from "convex/values";
import { z } from "zod";
import { EXERCISE_DATASET_REF } from "@/lib/exercises";
import { internal } from "./_generated/api";
import {
  internalSystemAction,
  internalSystemMutation,
  userQuery,
} from "./functions";
import {
  datasetRow,
  loadExerciseCatalog,
  searchExercises,
  upsertExerciseRows,
  type DatasetExercise,
} from "./model/exerciseCatalog";
import { parseInput } from "./model/validate";
import schema from "./schema";

const DATASET_URL = `https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@${EXERCISE_DATASET_REF}/data/exercises.json`;
const SEED_CHUNK = 100;

const searchInput = z.object({
  query: z.string().max(80).optional(),
  target: z.string().max(60).optional(),
  equipment: z.string().max(60).optional(),
  offset: z.number().int().min(0).max(5000).optional(),
});

export const search = userQuery({
  args: {
    query: v.optional(v.string()),
    target: v.optional(v.string()),
    equipment: v.optional(v.string()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) =>
    searchExercises(
      await loadExerciseCatalog(ctx),
      parseInput(searchInput, args, "exercise search"),
    ),
});

export const upsertRows = internalSystemMutation({
  args: { rows: v.array(schema.tables.exerciseCatalog.validator) },
  handler: async (ctx, { rows }) => await upsertExerciseRows(ctx.db, rows),
});

export const seed = internalSystemAction({
  args: {},
  handler: async (ctx) => {
    const res = await fetch(DATASET_URL);
    if (!res.ok)
      throw new Error(`Fetch failed: ${res.status} ${res.statusText}`);
    const rows = ((await res.json()) as DatasetExercise[]).map(datasetRow);
    let inserted = 0;
    let updated = 0;
    for (let i = 0; i < rows.length; i += SEED_CHUNK) {
      const result = await ctx.runMutation(
        internal.exerciseCatalog.upsertRows,
        {
          rows: rows.slice(i, i + SEED_CHUNK),
        },
      );
      inserted += result.inserted;
      updated += result.updated;
    }
    return { total: rows.length, inserted, updated };
  },
});
