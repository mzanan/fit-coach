import { v } from "convex/values";
import {
  PROGRESS_FATIGUE_WINDOW_DAYS,
  PROGRESS_SCAN_LIMIT,
} from "@/lib/bodyInputs";
import { shiftDay } from "@/lib/dates";
import { dayString } from "@/lib/validation";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userQuery } from "./functions";
import {
  fatigueAverageSince,
  latestMeasurement,
  recentScanDocs,
} from "./model/body";
import { parseInput } from "./model/validate";
import { isLive } from "./model/tombstones";

async function firstLoggedDay(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string | null> {
  let firstMeal: string | null = null;
  for await (const meal of ctx.db
    .query("meals")
    .withIndex("by_user_day", (q) => q.eq("userId", userId))) {
    if (isLive(meal)) {
      firstMeal = meal.logicalDay;
      break;
    }
  }
  let firstWorkout: string | null = null;
  for await (const workout of ctx.db
    .query("workouts")
    .withIndex("by_user_day", (q) => q.eq("userId", userId))) {
    if (isLive(workout)) {
      firstWorkout = workout.logicalDay;
      break;
    }
  }
  const starts = [firstMeal, firstWorkout].filter(
    (day): day is string => day !== null,
  );
  return starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : null;
}

async function daysWithMeals(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<number> {
  const days = await ctx.db
    .query("days")
    .withIndex("by_user_day", (q) => q.eq("userId", userId))
    .collect();
  return days.filter((day) => isLive(day) && day.mealCount > 0).length;
}

export async function progressOverviewOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  args: { today: string },
) {
  const today = parseInput(dayString, args.today);
  const [scans, firstDay, activeDays, fatigue, latestWaist, latestWeight] =
    await Promise.all([
      recentScanDocs(ctx, userId, PROGRESS_SCAN_LIMIT),
      firstLoggedDay(ctx, userId),
      daysWithMeals(ctx, userId),
      fatigueAverageSince(
        ctx,
        userId,
        shiftDay(today, -(PROGRESS_FATIGUE_WINDOW_DAYS - 1)),
      ),
      latestMeasurement(ctx, userId, "waist"),
      latestMeasurement(ctx, userId, "weight"),
    ]);
  return {
    firstLoggedDay: firstDay,
    daysWithMealsLogged: activeDays,
    fatigue,
    latestWaist,
    latestWeight,
    scans,
  };
}

export const overview = userQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => progressOverviewOf(ctx, ctx.user._id, args),
});
