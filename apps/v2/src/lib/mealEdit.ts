import type { Meal } from "@/lib/db/schema";
import { sameItemName } from "@/lib/search";

export interface MealEditInput {
  name?: string;
  category?: string;
  scale?: number;
  protein_g?: number;
  fat_g?: number;
  carbs_g?: number;
  alcohol_g?: number;
}

export type MealPatch = Partial<
  Pick<
    Meal,
    | "name"
    | "category"
    | "protein_g"
    | "fat_g"
    | "carbs_g"
    | "alcohol_g"
    | "place"
    | "fat_quality"
    | "catalog_item_id"
  >
>;

export interface CatalogSwitchInput extends MealEditInput {
  catalog_item_id?: string;
  item_name?: string;
}

export interface SwitchTarget {
  catalog_item_id: string;
  name: string;
  place: string | null;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
  fat_quality: string | null;
}

const MACRO_KEYS = ["protein_g", "fat_g", "carbs_g", "alcohol_g"] as const;

function scaled(value: number, factor: number): number {
  return Math.round(value * factor * 10) / 10;
}

export function mealEditPatch(
  meal: Meal,
  input: MealEditInput,
): { ok: true; patch: MealPatch } | { ok: false; error: string } {
  const macrosGiven = MACRO_KEYS.some((key) => input[key] !== undefined);
  if (input.scale !== undefined && macrosGiven) {
    return { ok: false, error: "Pass scale or macro numbers, not both." };
  }
  const patch: MealPatch = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.category !== undefined) patch.category = input.category;
  if (input.scale !== undefined) {
    const factor = input.scale;
    for (const key of MACRO_KEYS) patch[key] = scaled(meal[key], factor);
  }
  for (const key of MACRO_KEYS) {
    const value = input[key];
    if (value !== undefined) patch[key] = value;
  }
  if (!Object.keys(patch).length) {
    return { ok: false, error: "Nothing to change: pass at least one field." };
  }
  return { ok: true, patch };
}

export function catalogSwitchError(input: CatalogSwitchInput): string | null {
  if (!input.catalog_item_id) return null;
  if (!input.item_name) return "Pass item_name, the exact name of the catalog item, with catalog_item_id.";
  const extra = input.name !== undefined || input.scale !== undefined || MACRO_KEYS.some((key) => input[key] !== undefined);
  return extra ? "With catalog_item_id the app takes the name and macros from the item: pass no name, scale or macros." : null;
}

export function catalogSwitchPatch(target: SwitchTarget, category: string | undefined): MealPatch {
  return {
    catalog_item_id: target.catalog_item_id,
    name: target.name,
    place: target.place,
    protein_g: target.protein_g,
    fat_g: target.fat_g,
    carbs_g: target.carbs_g,
    alcohol_g: target.alcohol_g,
    fat_quality: target.fat_quality,
    ...(category !== undefined ? { category } : {}),
  };
}

export interface MealRef {
  meal_id: string;
  day: string;
  meal_name: string;
}

export function mealRefError(meal: Meal | null, ref: MealRef): string | null {
  if (!meal || meal.logical_day !== ref.day) {
    return `No meal with id ${ref.meal_id} on ${ref.day}. Read the day again and use an id from it.`;
  }
  if (!sameItemName(ref.meal_name, meal.name)) {
    return `Meal ${ref.meal_id} is "${meal.name}", not "${ref.meal_name}". Read the day again and pick the meal the user named.`;
  }
  return null;
}
