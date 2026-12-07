import type { SuggestMealsInput } from "@/lib/ai/coachToolSpecs";
import {
  currentTimeFor,
  daysSinceMonday,
  shiftDay,
  weekdayOf,
} from "@/lib/dates";
import { dayDeviations, weeklyStepsAverage } from "@/lib/dayClose";
import { caloriesTarget, hasMacros, kcalOf } from "@/lib/macros";
import { toMealDto } from "@/lib/mealDto";
import {
  filterRotation,
  fits,
  mealFitBands,
  mealFitTargets,
  remainingOf,
} from "@/lib/mealFit";
import { round } from "@/lib/utils";
import {
  evaluateProgression,
  PROGRESSION_SESSIONS_REQUIRED,
} from "@/lib/workoutHistory";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { searchCatalogOf } from "../catalog";
import { progressOverviewOf } from "../progress";
import { upcomingRemindersOf } from "../reminders";
import { recentScanDocs } from "./body";
import { activeItems } from "./catalog";
import { dayData, dayDetail } from "./dayData";
import { mealRow } from "./meals";
import { getProfile } from "./profiles";
import { todaysRoutine } from "./routine";
import { liveOnly } from "./tombstones";
import {
  exerciseSessions,
  hydrateWorkout,
  recentLiveWorkouts,
} from "./workouts";

const SUGGEST_MEALS_LIMIT = 12;
const HYDRATED_WORKOUTS = 3;
const SCAN_LIMIT = 2;

function scanView(scan: Doc<"bodyScans">) {
  return {
    taken_at: new Date(scan.takenAt).toISOString().slice(0, 10),
    weight_kg: scan.weightKg ?? null,
    skeletal_muscle_kg: scan.skeletalMuscleKg ?? null,
    body_fat_pct: scan.bodyFatPct ?? null,
    visceral_fat_level: scan.visceralFatLevel ?? null,
  };
}

export async function weeklyStepsThrough(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
): Promise<number | null> {
  const monday = shiftDay(today, -daysSinceMonday(today));
  const rows = await ctx.db
    .query("days")
    .withIndex("by_user_day", (q) =>
      q.eq("userId", userId).gte("logicalDay", monday).lte("logicalDay", today),
    )
    .collect();
  return weeklyStepsAverage(
    liveOnly(rows).map((row) => ({ steps: row.steps ?? null })),
  );
}

export async function dayStatusOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
) {
  const day = await dayData(ctx, userId, today);
  const deviations = day.summary
    ? dayDeviations(day.summary, day.meals.length)
    : [];
  return {
    closed: Boolean(day.dayRow?.closedAt),
    steps: day.dayRow?.steps ?? null,
    notes: day.dayRow?.notes ?? null,
    targets_set: day.targets !== null,
    deviations: deviations.map((line) => ({
      key: line.key,
      state: line.state,
      current: line.current,
      target: line.target,
    })),
    weekly_steps_average: await weeklyStepsThrough(ctx, userId, today),
  };
}

export async function closeDayOutputOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
) {
  const day = await dayData(ctx, userId, today);
  const targets = day.targets;
  return {
    logged: true,
    targets_set: targets !== null,
    day: {
      steps: day.dayRow?.steps ?? null,
      notes: day.dayRow?.notes ?? null,
      summary:
        day.summary && targets
          ? {
              protein_g: round(day.totals.protein_g),
              fat_g: round(day.totals.fat_g),
              carbs_g: round(day.totals.carbs_g),
              kcal: round(day.summary.kcal),
              protein_target: targets.protein_target,
              fat_target_min: targets.fat_min,
              fat_target_max: targets.fat_max,
              carbs_target: day.isGymDay
                ? targets.carbs_gym
                : targets.carbs_rest,
              kcal_target: day.summary.kcalTarget,
            }
          : null,
      deviations: day.summary
        ? dayDeviations(day.summary, day.meals.length).map((line) => ({
            key: line.key,
            state: line.state,
            current: line.current,
            target: line.target,
          }))
        : [],
      weekly_steps_average: await weeklyStepsThrough(ctx, userId, today),
    },
  };
}

async function todayView(ctx: QueryCtx, userId: Id<"users">, today: string) {
  const day = await dayData(ctx, userId, today);
  const targets = day.targets;
  const remaining = targets
    ? remainingOf(day.totals, mealFitTargets(targets, day.isGymDay))
    : null;
  return {
    day: day.day,
    isGymDay: day.isGymDay,
    targets_set: targets !== null,
    targets: targets
      ? {
          protein_g: targets.protein_target,
          fat_min_g: targets.fat_min,
          fat_max_g: targets.fat_max,
          fat_floor_g: targets.fat_floor,
          carbs_g: day.isGymDay ? targets.carbs_gym : targets.carbs_rest,
          calories: caloriesTarget(targets, day.isGymDay),
        }
      : null,
    totals: {
      protein_g: round(day.totals.protein_g),
      fat_g: round(day.totals.fat_g),
      carbs_g: round(day.totals.carbs_g),
      alcohol_g: round(day.totals.alcohol_g ?? 0),
      kcal: round(kcalOf(day.totals)),
    },
    remaining: remaining
      ? {
          protein_g: round(remaining.protein_g),
          fat_g: round(remaining.fat_g),
          carbs_g: round(remaining.carbs_g),
          kcal: round(remaining.kcal),
        }
      : null,
    meals: day.meals.map((meal) => toMealDto(mealRow(meal))),
  };
}

export async function suggestMealsOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
  { category, company, delivery_only }: SuggestMealsInput,
) {
  const day = await dayData(ctx, userId, today);
  if (!day.targets) return { items: [], reason: "no_targets" };
  const targets = mealFitTargets(day.targets, day.isGymDay);
  const bands = mealFitBands(day.targets, day.isGymDay);
  const remaining = remainingOf(day.totals, targets);
  const catalog = (await activeItems(ctx.db, userId)).map((item) => ({
    id: item._id,
    name: item.name,
    place: item.place ?? null,
    protein_g: item.proteinG ?? null,
    fat_g: item.fatG ?? null,
    carbs_g: item.carbsG ?? null,
    alcohol_g: item.alcoholG,
    closed_weekdays: item.closedWeekdays ?? null,
    dinner_only: item.dinnerOnly,
    company: item.company ?? null,
    delivery: item.delivery,
  }));
  const items = filterRotation(catalog, {
    weekday: weekdayOf(today),
    category,
    company,
    deliveryOnly: delivery_only,
  })
    .flatMap((item) => {
      const macros = {
        protein_g: item.protein_g,
        fat_g: item.fat_g,
        carbs_g: item.carbs_g,
        alcohol_g: item.alcohol_g,
      };
      return hasMacros(macros) ? [{ ...item, ...macros }] : [];
    })
    .filter((item) => fits(item, remaining, bands))
    .map((item) => ({
      id: item.id,
      name: item.name,
      place: item.place,
      protein_g: item.protein_g,
      fat_g: item.fat_g,
      carbs_g: item.carbs_g,
      alcohol_g: item.alcohol_g,
      kcal: round(kcalOf(item)),
      remaining_after: {
        protein_g: round(remaining.protein_g - item.protein_g),
        fat_g: round(remaining.fat_g - item.fat_g),
        carbs_g: round(remaining.carbs_g - item.carbs_g),
        kcal: round(remaining.kcal - kcalOf(item)),
      },
    }))
    .sort((a, b) => b.protein_g - a.protein_g)
    .slice(0, SUGGEST_MEALS_LIMIT);
  return { category, items };
}

export async function progressionOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  exerciseName: string,
) {
  const sessions = await exerciseSessions(
    ctx,
    userId,
    exerciseName,
    PROGRESSION_SESSIONS_REQUIRED,
  );
  const result = evaluateProgression(sessions);
  return {
    exercise: exerciseName,
    eligible: result.eligible,
    reason: result.reason,
  };
}

async function workoutsView(ctx: QueryCtx, userId: Id<"users">, limit: number) {
  const recent = await recentLiveWorkouts(ctx, userId, limit);
  const hydrated = await Promise.all(
    recent
      .slice(0, HYDRATED_WORKOUTS)
      .map((workout) => hydrateWorkout(ctx, workout)),
  );
  return {
    workouts: hydrated.map((workout) => ({
      day: workout.logicalDay,
      label: workout.label ?? null,
      exercises: workout.exercises.map((exercise) => ({
        name: exercise.name,
        sets: exercise.sets.map((set) => ({
          reps: set.reps ?? null,
          weight: set.weight ?? null,
          per_side: set.perSide,
          is_pr: set.isPr,
        })),
      })),
    })),
    older: recent.slice(HYDRATED_WORKOUTS).map((workout) => ({
      day: workout.logicalDay,
      label: workout.label ?? null,
    })),
  };
}

async function progressView(ctx: QueryCtx, userId: Id<"users">, today: string) {
  const overview = await progressOverviewOf(ctx, userId, { today });
  return {
    first_logged_day: overview.firstLoggedDay,
    distinct_days_with_meals_logged: overview.daysWithMealsLogged,
    fatigue_last_14_days:
      overview.fatigue == null
        ? null
        : {
            average_score: round(overview.fatigue.average, 1),
            entries: overview.fatigue.count,
          },
    latest_waist_cm:
      overview.latestWaist?.value != null
        ? {
            value: overview.latestWaist.value,
            day: overview.latestWaist.logicalDay,
          }
        : null,
    latest_weight_kg:
      overview.latestWeight?.value != null
        ? {
            value: overview.latestWeight.value,
            day: overview.latestWeight.logicalDay,
          }
        : null,
    scans: overview.scans.map(scanView),
  };
}

type ReadInput = Record<string, unknown>;

export async function coachRead(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
  tool: string,
  input: ReadInput,
): Promise<unknown> {
  switch (tool) {
    case "get_current_time": {
      const profile = await getProfile(ctx, userId);
      return currentTimeFor(
        {
          timezone: profile?.timezone,
          day_cutoff_hour: profile?.dayCutoffHour,
        },
        today,
      );
    }
    case "get_today":
      return todayView(ctx, userId, today);
    case "get_day":
      return dayDetail(ctx, userId, String(input.day));
    case "get_day_status":
      return dayStatusOf(ctx, userId, today);
    case "suggest_meals":
      return suggestMealsOf(
        ctx,
        userId,
        today,
        input as unknown as SuggestMealsInput,
      );
    case "search_catalog":
      return searchCatalogOf(ctx, userId, input.queries as string[]);
    case "get_workouts":
      return workoutsView(ctx, userId, Number(input.limit));
    case "get_body_scans":
      return {
        scans: (await recentScanDocs(ctx, userId, SCAN_LIMIT)).map(scanView),
      };
    case "check_progression_eligible":
      return progressionOf(ctx, userId, String(input.exercise_name));
    case "get_todays_routine":
      return todaysRoutine(ctx, userId, today);
    case "get_progress_overview":
      return progressView(ctx, userId, today);
    case "get_upcoming_reminders":
      return { reminders: await upcomingRemindersOf(ctx, userId, { today }) };
    default:
      return { error: `Unknown tool ${tool}.` };
  }
}
