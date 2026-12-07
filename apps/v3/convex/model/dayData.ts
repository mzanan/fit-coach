import { kcalOf, macroSummary, sumMacros } from "@/lib/macros";
import { toMealDto } from "@/lib/mealDto";
import { round } from "@/lib/utils";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { dayTypeOf, findDay } from "./days";
import { mealRow, mealsOfDay } from "./meals";
import { planFor, targetsOfPlan } from "./plans";
import { getProfile, targetsFromProfile } from "./profiles";
import { getLiveWorkout, hydrateWorkout } from "./workouts";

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

export async function dayDetail(
  ctx: QueryCtx,
  userId: Id<"users">,
  day: string,
) {
  const [data, workoutDoc, plan] = await Promise.all([
    dayData(ctx, userId, day),
    getLiveWorkout(ctx, userId, day),
    planFor(ctx, userId, day),
  ]);
  const workout = workoutDoc ? await hydrateWorkout(ctx, workoutDoc) : null;
  return {
    day,
    day_type: data.dayRow?.dayType ?? data.dayType,
    steps: data.dayRow?.steps ?? null,
    notes: data.dayRow?.notes ?? null,
    closed: Boolean(data.dayRow?.closedAt),
    meals: data.meals.map((meal) => toMealDto(mealRow(meal))),
    totals: { ...data.totals, kcal: round(kcalOf(data.totals)) },
    plan: plan
      ? { phase: plan.phase, effective_from: plan.effectiveFrom }
      : null,
    targets: plan ? targetsOfPlan(plan) : data.targets,
    workout: workout
      ? {
          label: workout.label ?? null,
          notes: workout.notes ?? null,
          exercises: workout.exercises.map((exercise) => ({
            name: exercise.name,
            exercise_catalog_id: exercise.exerciseCatalogId ?? null,
            notes: exercise.notes ?? null,
            sets: exercise.sets.map((set) => ({
              reps: set.reps ?? null,
              weight: set.weight ?? null,
              per_side: set.perSide,
              is_pr: set.isPr,
            })),
          })),
        }
      : null,
  };
}
