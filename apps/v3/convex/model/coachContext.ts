import { reminderLines } from "@/lib/ai/coachInstructions";
import {
  categoryLabel,
  COACH_PROMPT_ITEMS_MAX,
  fatigueTimeLabel,
  measurementUnit,
} from "@/lib/constants";
import { shiftDay, todayLogicalDay } from "@/lib/dates";
import { caloriesTarget, kcalOf } from "@/lib/macros";
import { round } from "@/lib/utils";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { upcomingRemindersOf } from "../reminders";
import { latestMeasurement, recentScanDocs } from "./body";
import { weeklyStepsThrough } from "./coachReads";
import { dayData } from "./dayData";
import { listMemoryFiles } from "./memory";
import { dayConfigOf, getProfile } from "./profiles";
import { activeRules } from "./rules";
import { liveOnly } from "./tombstones";
import { TARGETS_NOT_SET_MODEL_LINE } from "@/lib/ai/snapshotText";

export function coachToday(profile: Doc<"profiles"> | null): string {
  return todayLogicalDay(dayConfigOf(profile));
}

export async function coachPromptData(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
) {
  const [profile, rules, memoryFiles, health, items, reminders] =
    await Promise.all([
      getProfile(ctx, userId),
      activeRules(ctx, userId),
      listMemoryFiles(ctx, userId),
      ctx.db
        .query("healthEvents")
        .withIndex("by_user_started", (q) => q.eq("userId", userId))
        .order("desc")
        .collect(),
      ctx.db
        .query("pendingItems")
        .withIndex("by_user_done", (q) =>
          q.eq("userId", userId).eq("doneOn", undefined),
        )
        .collect(),
      upcomingRemindersOf(ctx, userId, { today }),
    ]);
  return {
    today,
    profile: {
      timezone: profile?.timezone ?? null,
      sex: profile?.sex ?? null,
      birth_year: profile?.birthYear ?? null,
      height_cm: profile?.heightCm ?? null,
      dining_mode: profile?.diningMode ?? null,
      coach_rules: profile?.coachRules ?? null,
      summary_rules: profile?.summaryRules ?? null,
    },
    chatLanguage: profile?.chatLanguage ?? null,
    currentLocation: profile?.currentLocation ?? null,
    rules: rules.map((rule) => ({ key: rule.key, value: rule.value })),
    memoryFiles: memoryFiles.map((file) => ({
      path: file.path,
      content: file.content,
    })),
    openHealth: liveOnly(health)
      .filter((event) => event.resolvedOn === undefined)
      .slice(0, COACH_PROMPT_ITEMS_MAX)
      .map((event) => ({
        kind: event.kind,
        title: event.title,
        started_on: event.startedOn,
      })),
    openItems: liveOnly(items)
      .sort(
        (a, b) =>
          (a.dueOn ?? "9999-12-31").localeCompare(b.dueOn ?? "9999-12-31") ||
          b.createdAt - a.createdAt,
      )
      .slice(0, COACH_PROMPT_ITEMS_MAX)
      .map((item) => ({
        kind: item.kind,
        text: item.text,
        due_on: item.dueOn ?? null,
      })),
    reminderLines: reminderLines(reminders),
  };
}

async function proteinWeekLine(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
  proteinTarget: number | null,
): Promise<string> {
  const from = shiftDay(today, -6);
  const meals = liveOnly(
    await ctx.db
      .query("meals")
      .withIndex("by_user_day", (q) =>
        q.eq("userId", userId).gte("logicalDay", from).lte("logicalDay", today),
      )
      .collect(),
  );
  const byDay = new Map<string, number>();
  for (const meal of meals) {
    byDay.set(
      meal.logicalDay,
      (byDay.get(meal.logicalDay) ?? 0) + meal.proteinG,
    );
  }
  if (proteinTarget === null) return `Last 7 days: ${byDay.size} days logged.`;
  const hit = [...byDay.values()].filter(
    (protein) => protein >= proteinTarget * 0.9,
  ).length;
  return `Last 7 days: ${byDay.size} days logged, protein target hit on ${hit}.`;
}

async function fatigueLines(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
): Promise<string[]> {
  const rows = liveOnly(
    await ctx.db
      .query("fatigueLogs")
      .withIndex("by_user_day_time", (q) =>
        q.eq("userId", userId).eq("logicalDay", today),
      )
      .collect(),
  );
  if (!rows.length) return [];
  const parts = rows.map((row) =>
    row.score !== undefined
      ? `${fatigueTimeLabel(row.timeOfDay)} ${row.score}/5`
      : `${fatigueTimeLabel(row.timeOfDay)} sleep logged, energy score pending`,
  );
  return [`Fatigue logged today: ${parts.join(", ")}.`];
}

async function scanLines(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string[]> {
  const [scan] = await recentScanDocs(ctx, userId, 1);
  if (!scan) return [];
  const parts = [
    scan.weightKg !== undefined ? `weight ${scan.weightKg}kg` : null,
    scan.skeletalMuscleKg !== undefined
      ? `skeletal muscle ${scan.skeletalMuscleKg}kg`
      : null,
    scan.bodyFatPct !== undefined ? `body fat ${scan.bodyFatPct}%` : null,
    scan.visceralFatLevel !== undefined
      ? `visceral fat ${scan.visceralFatLevel}`
      : null,
  ].filter(Boolean);
  if (!parts.length) return [];
  const day = new Date(scan.takenAt).toISOString().slice(0, 10);
  return [`Latest InBody scan (${day}): ${parts.join(", ")}.`];
}

async function measurementLines(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string[]> {
  const [waist, weight] = await Promise.all([
    latestMeasurement(ctx, userId, "waist"),
    latestMeasurement(ctx, userId, "weight"),
  ]);
  const parts = [
    waist?.value != null
      ? `waist ${waist.value}${measurementUnit("waist")} (${waist.logicalDay})`
      : null,
    weight?.value != null
      ? `weight ${weight.value}${measurementUnit("weight")} (${weight.logicalDay})`
      : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length
    ? [`Latest logged measurements: ${parts.join(", ")}.`]
    : [];
}

export async function coachSnapshotLines(
  ctx: QueryCtx,
  userId: Id<"users">,
  today: string,
): Promise<string[]> {
  const day = await dayData(ctx, userId, today);
  const targets = day.targets;
  const kind = day.isGymDay ? "gym" : "rest";
  const targetsLine = targets
    ? `Targets: protein ${targets.protein_target}g, fat ${targets.fat_min}-${targets.fat_max}g (floor ${targets.fat_floor}g), carbs ${day.isGymDay ? targets.carbs_gym : targets.carbs_rest}g (${kind} day), calories ${caloriesTarget(targets, day.isGymDay)}.`
    : TARGETS_NOT_SET_MODEL_LINE;
  const totals = day.totals;
  const totalsLine = `Today (${today}, ${kind} day) totals: protein ${round(totals.protein_g)}g, fat ${round(totals.fat_g)}g, carbs ${round(totals.carbs_g)}g, calories ${round(kcalOf(totals))}.`;
  const mealLines = day.meals.length
    ? day.meals.map(
        (meal) =>
          `- ${categoryLabel(meal.category)}: ${meal.name}, protein ${round(meal.proteinG)}g, fat ${round(meal.fatG)}g, carbs ${round(meal.carbsG)}g, ${round(
            kcalOf({
              protein_g: meal.proteinG,
              fat_g: meal.fatG,
              carbs_g: meal.carbsG,
              alcohol_g: meal.alcoholG,
            }),
          )} kcal${meal.fatQuality ? `, ${meal.fatQuality}` : ""}`,
      )
    : ["- No meals logged yet today."];
  const dayStatus = day.dayRow
    ? [
        `Day status: ${day.dayRow.closedAt ? "closed" : "open"}, steps ${day.dayRow.steps ?? "not logged"}, weekly steps avg ${(await weeklyStepsThrough(ctx, userId, today)) ?? "n/a"}.`,
      ]
    : [];
  const reminders = reminderLines(
    await upcomingRemindersOf(ctx, userId, { today }),
  );
  return [
    targetsLine,
    totalsLine,
    "Meals logged today:",
    ...mealLines,
    await proteinWeekLine(ctx, userId, today, targets?.protein_target ?? null),
    ...dayStatus,
    ...(await fatigueLines(ctx, userId, today)),
    ...(await scanLines(ctx, userId)),
    ...(await measurementLines(ctx, userId)),
    ...reminders,
  ];
}
