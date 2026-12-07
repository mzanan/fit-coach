import { macroSummary, sumMacros } from "@/lib/macros";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { dayTypeOf, findDay } from "./days";
import { mealsOfDay } from "./meals";
import { getProfile, targetsFromProfile } from "./profiles";

export async function dayData(ctx: QueryCtx, userId: Id<"users">, day: string) {
  const [meals, dayRow, profile] = await Promise.all([
    mealsOfDay(ctx.db, userId, day),
    findDay(ctx.db, userId, day),
    getProfile(ctx, userId),
  ]);
  const totals = sumMacros(
    meals.map((meal) => ({
      protein_g: meal.proteinG,
      fat_g: meal.fatG,
      carbs_g: meal.carbsG,
      alcohol_g: meal.alcoholG,
    })),
  );
  const dayType = await dayTypeOf(ctx.db, userId, day, dayRow);
  const isGymDay = dayType === "gym";
  const targets = profile ? targetsFromProfile(profile) : null;
  const summary = targets ? macroSummary(totals, targets, isGymDay) : null;
  return { day, meals, totals, summary, targets, isGymDay, dayType, dayRow };
}
