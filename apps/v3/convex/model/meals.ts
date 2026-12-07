import type { GenericDatabaseReader, WithoutSystemFields } from "convex/server";
import type { MealPatch } from "@/lib/mealEdit";
import { round } from "@/lib/utils";
import type { LoggedMeal } from "@/lib/writeChecks";
import type { MealRecord } from "@/types/meal";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { activeItems, resolveCatalogMeal, type ResolvedMeal } from "./catalog";
import { createDay, findDay } from "./days";
import { liveOnly } from "./tombstones";
import type { UserMutationCtx } from "./writeContext";

type Reader = GenericDatabaseReader<DataModel>;

export type MealFields = Omit<
  WithoutSystemFields<Doc<"meals">>,
  "userId" | "createdAt" | "legacyId" | "deletedAt"
>;

export function mealRow(meal: Doc<"meals">): MealRecord {
  return {
    id: meal._id,
    user_id: meal.userId,
    logical_day: meal.logicalDay,
    category: meal.category,
    name: meal.name,
    place: meal.place ?? null,
    protein_g: meal.proteinG,
    fat_g: meal.fatG,
    carbs_g: meal.carbsG,
    alcohol_g: meal.alcoholG,
    fat_quality: meal.fatQuality ?? null,
    catalog_item_id: meal.catalogItemId ?? null,
    created_at: new Date(meal.createdAt),
  };
}

export function mealPatchFields(patch: MealPatch): Partial<MealFields> {
  const fields: Partial<MealFields> = {};
  if (patch.name !== undefined) fields.name = patch.name;
  if (patch.category !== undefined) fields.category = patch.category;
  if (patch.protein_g !== undefined) fields.proteinG = patch.protein_g;
  if (patch.fat_g !== undefined) fields.fatG = patch.fat_g;
  if (patch.carbs_g !== undefined) fields.carbsG = patch.carbs_g;
  if (patch.alcohol_g !== undefined) fields.alcoholG = patch.alcohol_g;
  if (patch.place !== undefined) fields.place = patch.place ?? undefined;
  if (patch.fat_quality !== undefined) {
    fields.fatQuality = patch.fat_quality ?? undefined;
  }
  if (patch.catalog_item_id !== undefined) {
    fields.catalogItemId = (patch.catalog_item_id ?? undefined) as
      Id<"catalogItems"> | undefined;
  }
  return fields;
}

export async function mealsOfDay(
  db: Reader,
  userId: Id<"users">,
  day: string,
): Promise<Doc<"meals">[]> {
  const meals = liveOnly(
    await db
      .query("meals")
      .withIndex("by_user_day", (q) =>
        q.eq("userId", userId).eq("logicalDay", day),
      )
      .collect(),
  );
  return meals.sort(
    (a, b) => a.createdAt - b.createdAt || a._id.localeCompare(b._id),
  );
}

export function loggedMeal(meal: Doc<"meals">): LoggedMeal {
  return {
    id: meal._id,
    name: meal.name,
    category: meal.category,
    catalog_item_id: meal.catalogItemId ?? null,
  };
}

export async function insertMeal(
  ctx: UserMutationCtx,
  fields: MealFields,
): Promise<Id<"meals">> {
  return await ctx.db.insert("meals", {
    ...fields,
    userId: ctx.user._id,
    createdAt: Date.now(),
  });
}

export async function insertResolvedMeal(
  ctx: UserMutationCtx,
  meal: ResolvedMeal,
  category: string,
  day: string,
): Promise<Id<"meals">> {
  return await insertMeal(ctx, {
    logicalDay: day,
    category,
    name: meal.name,
    place: meal.place ?? undefined,
    proteinG: meal.protein_g,
    fatG: meal.fat_g,
    carbsG: meal.carbs_g,
    alcoholG: meal.alcohol_g,
    fatQuality: meal.fat_quality ?? undefined,
    catalogItemId: meal.catalog_item_id,
  });
}

export interface EstimatedMeal {
  name: string;
  place?: string | null;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
}

export async function insertEstimatedMeal(
  ctx: UserMutationCtx,
  meal: EstimatedMeal,
  category: string,
  day: string,
): Promise<Id<"meals">> {
  return await insertMeal(ctx, {
    logicalDay: day,
    category,
    name: meal.name,
    place: meal.place ?? undefined,
    proteinG: round(meal.protein_g),
    fatG: round(meal.fat_g),
    carbsG: round(meal.carbs_g),
    alcoholG: round(meal.alcohol_g),
  });
}

async function insertAutoMeals(ctx: UserMutationCtx, day: Doc<"days">) {
  const items = (await activeItems(ctx.db, ctx.user._id)).filter(
    (item) =>
      item.autoCategory &&
      (item.autoDayType === "any" || item.autoDayType === day.dayType),
  );
  for (const item of items) {
    const resolved = await resolveCatalogMeal(ctx.db, ctx.user._id, {
      itemId: item._id,
      itemName: item.name,
    });
    if (resolved.ok && item.autoCategory) {
      await insertResolvedMeal(
        ctx,
        resolved.meal,
        item.autoCategory,
        day.logicalDay,
      );
    }
  }
}

export async function ensureDay(
  ctx: UserMutationCtx,
  day: string,
): Promise<Doc<"days">> {
  const existing = await findDay(ctx.db, ctx.user._id, day);
  if (existing && !existing.autoMealsPending) return existing;
  const row = existing ?? (await createDay(ctx.db, ctx.user._id, day, false));
  if (existing)
    await ctx.db.patch("days", existing._id, { autoMealsPending: undefined });
  await insertAutoMeals(ctx, row);
  const saved = await findDay(ctx.db, ctx.user._id, day);
  if (!saved) throw new Error("Failed to create day row");
  return saved;
}
