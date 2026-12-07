import { v } from "convex/values";
import { kcalOf } from "@/lib/macros";
import { toMealDto } from "@/lib/mealDto";
import { round } from "@/lib/utils";
import { userQuery } from "./functions";
import { dayData } from "./model/dayData";
import { mealRow } from "./model/meals";
import { planFor, targetsOfPlan } from "./model/plans";
import { getLiveWorkout, hydrateWorkout } from "./model/workouts";

export const get = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => await dayData(ctx, ctx.user._id, day),
});

export const detail = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => {
    const userId = ctx.user._id;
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
  },
});
