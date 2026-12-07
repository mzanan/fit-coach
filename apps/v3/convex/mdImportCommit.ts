import { ConvexError, v } from "convex/values";
import { z } from "zod";
import {
  importedCatalogItem,
  importedDay,
  importedRule,
  mdExtraction,
} from "@/lib/ai/mdExtraction";
import { internal } from "./_generated/api";
import { internalUserMutation, userAction } from "./functions";
import { newKeys } from "./model/embeddedKeys";
import { insertMeal } from "./model/meals";
import { clearUserImports } from "./mdImportStore";
import { liveOnly } from "./model/tombstones";
import { parseInput } from "./model/validate";
import { getLiveWorkout } from "./model/workouts";
import type { UserMutationCtx } from "./model/writeContext";
import { saveWrite } from "./rules";
import { ruleKey } from "@/lib/userMemory";

export const DAYS_PER_BATCH = 15;

type ImportedDay = z.infer<typeof importedDay>;

export interface MdImportResult {
  meals: number;
  workouts: number;
  catalogItems: number;
  rules: number;
  bodyScans: number;
  skippedCatalogItems: number;
  skippedDuplicates: number;
}

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

function mealKey(day: string, category: string, name: string): string {
  return `${day}|${category}|${nameKey(name)}`;
}

function batches<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function loggedMealCounts(
  ctx: UserMutationCtx,
  day: string,
): Promise<Map<string, number>> {
  const meals = liveOnly(
    await ctx.db
      .query("meals")
      .withIndex("by_user_day", (q) =>
        q.eq("userId", ctx.user._id).eq("logicalDay", day),
      )
      .collect(),
  );
  const counts = new Map<string, number>();
  for (const meal of meals) {
    const key = mealKey(day, meal.category, meal.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

async function commitDay(ctx: UserMutationCtx, day: ImportedDay) {
  let meals = 0;
  let skipped = 0;
  const logged = await loggedMealCounts(ctx, day.day);
  for (const meal of day.meals) {
    const key = mealKey(day.day, meal.category, meal.name);
    const already = logged.get(key) ?? 0;
    if (already > 0) {
      logged.set(key, already - 1);
      skipped += 1;
      continue;
    }
    await insertMeal(ctx, {
      logicalDay: day.day,
      category: meal.category,
      name: meal.name.trim(),
      place: meal.place?.trim() || undefined,
      proteinG: meal.protein_g,
      fatG: meal.fat_g,
      carbsG: meal.carbs_g,
      alcoholG: 0,
      fatQuality: meal.fat_quality ?? undefined,
    });
    meals += 1;
  }
  if (!day.workout) return { meals, workouts: 0, skipped };
  if (await getLiveWorkout(ctx, ctx.user._id, day.day)) {
    return { meals, workouts: 0, skipped: skipped + 1 };
  }
  const exerciseKeys = newKeys(day.workout.exercises.length);
  await ctx.db.insert("workouts", {
    userId: ctx.user._id,
    createdAt: Date.now(),
    logicalDay: day.day,
    label: day.workout.label?.trim() || undefined,
    notes: day.workout.notes?.trim() || undefined,
    exercises: day.workout.exercises.map((exercise, sort) => {
      const setKeys = newKeys(exercise.sets.length);
      return {
        key: exerciseKeys[sort],
        name: exercise.name.trim(),
        sort,
        notes: exercise.notes?.trim() || undefined,
        sets: exercise.sets.map((set, index) => ({
          key: setKeys[index],
          setIndex: index + 1,
          reps: set.reps ?? undefined,
          weight: set.weight ?? undefined,
          perSide: set.per_side ?? false,
          isPr: false,
        })),
      };
    }),
  });
  return { meals, workouts: 1, skipped };
}

export const commitDays = internalUserMutation({
  args: { days: v.array(v.any()) },
  handler: async (ctx, args) => {
    const days = parseInput(z.array(importedDay), args.days, "import days");
    const totals = { meals: 0, workouts: 0, skipped: 0 };
    for (const day of days) {
      const done = await commitDay(ctx, day);
      totals.meals += done.meals;
      totals.workouts += done.workouts;
      totals.skipped += done.skipped;
    }
    return totals;
  },
});

export const commitCatalogItems = internalUserMutation({
  args: { items: v.array(v.any()) },
  handler: async (ctx, args) => {
    const items = parseInput(
      z.array(importedCatalogItem),
      args.items,
      "catalog items",
    );
    const existing = liveOnly(
      await ctx.db
        .query("catalogItems")
        .withIndex("by_user_archived", (q) => q.eq("userId", ctx.user._id))
        .collect(),
    );
    const taken = new Set(existing.map((item) => nameKey(item.name)));
    let added = 0;
    const now = Date.now();
    for (const item of items) {
      const key = nameKey(item.name);
      if (taken.has(key)) continue;
      taken.add(key);
      await ctx.db.insert("catalogItems", {
        userId: ctx.user._id,
        createdAt: now,
        updatedAt: now,
        name: item.name.trim(),
        place: item.place?.trim() || undefined,
        proteinG: item.protein_g ?? undefined,
        fatG: item.fat_g ?? undefined,
        carbsG: item.carbs_g ?? undefined,
        alcoholG: 0,
        fatQuality: item.fat_quality ?? undefined,
        notes: item.notes?.trim() || undefined,
        isComposable: false,
        archived: false,
        delivery: false,
        dinnerOnly: false,
        components: [],
        timesLogged: 0,
      });
      added += 1;
    }
    return { added, skipped: items.length - added };
  },
});

export const commitRules = internalUserMutation({
  args: { rules: v.array(v.any()) },
  handler: async (ctx, args) => {
    const rules = parseInput(z.array(importedRule), args.rules, "rules");
    let saved = 0;
    for (const rule of rules) {
      const key = ruleKey(rule.key);
      const value = rule.value.trim();
      if (!key || !value) continue;
      await saveWrite.handler(ctx, { key, value });
      saved += 1;
    }
    return saved;
  },
});

export const clearImports = internalUserMutation({
  args: {},
  handler: async (ctx) => {
    await clearUserImports(ctx, ctx.user._id);
  },
});

export const commit = userAction({
  args: { payload: v.any() },
  handler: async (ctx, { payload }): Promise<MdImportResult> => {
    const parsed = mdExtraction.safeParse(payload);
    if (!parsed.success) {
      throw new ConvexError(
        `Invalid import: ${parsed.error.issues[0]?.message ?? "bad payload"}`,
      );
    }
    const data = parsed.data;
    const result: MdImportResult = {
      meals: 0,
      workouts: 0,
      catalogItems: 0,
      rules: 0,
      bodyScans: 0,
      skippedCatalogItems: 0,
      skippedDuplicates: 0,
    };
    for (const days of batches(data.days, DAYS_PER_BATCH)) {
      const done = await ctx.runMutation(internal.mdImportCommit.commitDays, {
        days,
      });
      result.meals += done.meals;
      result.workouts += done.workouts;
      result.skippedDuplicates += done.skipped;
    }
    if (data.catalog_items.length) {
      const items = await ctx.runMutation(
        internal.mdImportCommit.commitCatalogItems,
        { items: data.catalog_items },
      );
      result.catalogItems = items.added;
      result.skippedCatalogItems = items.skipped;
    }
    if (data.rules.length) {
      result.rules = await ctx.runMutation(
        internal.mdImportCommit.commitRules,
        { rules: data.rules },
      );
    }
    if (data.body_scans.length) {
      result.bodyScans = await ctx.runMutation(
        internal.bodyScans.insertImported,
        {
          scans: data.body_scans.map((scan) => ({
            taken_at: scan.taken_at,
            weight_kg: scan.weight_kg ?? null,
            skeletal_muscle_kg: scan.skeletal_muscle_kg ?? null,
            body_fat_kg: scan.body_fat_kg ?? null,
            body_fat_pct: scan.body_fat_pct ?? null,
            bmi: scan.bmi ?? null,
            visceral_fat_level: scan.visceral_fat_level ?? null,
            bmr_kcal: scan.bmr_kcal ?? null,
            inbody_score: scan.inbody_score ?? null,
            waist_circumference_cm: scan.waist_circumference_cm ?? null,
            height_cm: scan.height_cm ?? null,
          })),
        },
      );
    }
    await ctx.runMutation(internal.mdImportCommit.clearImports, {});
    return result;
  },
});
