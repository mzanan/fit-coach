import { v } from "convex/values";
import {
  ADHERENCE_MAX_DAYS,
  DAILY_INTAKE_DAYS,
  importedScanInput,
  noonOfDayMs,
  RECENT_SCANS_MAX,
  SCAN_HISTORY_LIMIT,
  scanDateMs,
  scanInput,
  type ScanInput,
} from "@/lib/bodyInputs";
import { logicalDayOf, shiftDay } from "@/lib/dates";
import { kcalOf } from "@/lib/macros";
import type { Targets } from "@/lib/targets";
import { dayString } from "@/lib/validation";
import type { Doc, Id } from "./_generated/dataModel";
import { env, type QueryCtx } from "./_generated/server";
import { visionConfigOf } from "@/lib/inbody/vision";
import { internalUserMutation, userMutation, userQuery } from "./functions";
import {
  importedScanFieldsOf,
  recentScanDocs,
  scanAt,
  scanFieldsOf,
} from "./model/body";
import { parseInput } from "./model/validate";
import { requireLiveOwned } from "./model/ownership";
import { dayConfigOf, getProfile, targetsFromProfile } from "./model/profiles";
import { liveOnly } from "./model/tombstones";
import type { UserMutationCtx } from "./model/writeContext";

const scanArg = v.record(v.string(), v.union(v.string(), v.number(), v.null()));

function diff(a: number | undefined, b: number | undefined): number | null {
  if (a === undefined || b === undefined) return null;
  return Math.round((a - b) * 100) / 100;
}

function daysBack(fromDay: string, toDay: string): string[] {
  const days: string[] = [];
  let cursor = toDay;
  while (cursor >= fromDay && days.length < ADHERENCE_MAX_DAYS) {
    days.push(cursor);
    cursor = shiftDay(cursor, -1);
  }
  return days;
}

async function mealsInRange(
  ctx: QueryCtx,
  userId: Id<"users">,
  fromDay: string,
  toDay: string,
): Promise<Doc<"meals">[]> {
  return liveOnly(
    await ctx.db
      .query("meals")
      .withIndex("by_user_day", (q) =>
        q
          .eq("userId", userId)
          .gte("logicalDay", fromDay)
          .lte("logicalDay", toDay),
      )
      .collect(),
  );
}

async function workoutsInRange(
  ctx: QueryCtx,
  userId: Id<"users">,
  fromDay: string,
  toDay: string,
): Promise<Doc<"workouts">[]> {
  return liveOnly(
    await ctx.db
      .query("workouts")
      .withIndex("by_user_day", (q) =>
        q
          .eq("userId", userId)
          .gte("logicalDay", fromDay)
          .lte("logicalDay", toDay),
      )
      .collect(),
  );
}

async function periodAdherence(
  ctx: QueryCtx,
  userId: Id<"users">,
  targets: Targets | null,
  fromDay: string,
  toDay: string,
) {
  const days = daysBack(fromDay, toDay);
  const firstDay = days[days.length - 1] ?? toDay;
  const [meals, workouts] = await Promise.all([
    mealsInRange(ctx, userId, firstDay, toDay),
    workoutsInRange(ctx, userId, firstDay, toDay),
  ]);

  const byDay = new Map<string, { protein: number; kcal: number }>();
  for (const meal of meals) {
    const current = byDay.get(meal.logicalDay) ?? { protein: 0, kcal: 0 };
    current.protein += meal.proteinG;
    current.kcal += kcalOf({
      protein_g: meal.proteinG,
      fat_g: meal.fatG,
      carbs_g: meal.carbsG,
      alcohol_g: meal.alcoholG,
    });
    byDay.set(meal.logicalDay, current);
  }

  const logged = [...byDay.values()];
  const average = (pick: (day: { protein: number; kcal: number }) => number) =>
    logged.length
      ? Math.round(
          logged.reduce((total, day) => total + pick(day), 0) / logged.length,
        )
      : null;

  const daily = [...days]
    .reverse()
    .slice(-DAILY_INTAKE_DAYS)
    .map((day) => {
      const intake = byDay.get(day);
      return { day, kcal: intake ? Math.round(intake.kcal) : null };
    });

  return {
    adherence: {
      days: days.length,
      daysLogged: byDay.size,
      proteinHitDays: targets
        ? logged.filter((day) => day.protein >= targets.protein_target * 0.9)
            .length
        : null,
      avgProtein: average((day) => day.protein),
      avgKcal: average((day) => day.kcal),
      kcalTarget: targets ? targets.calories_target : null,
      proteinTarget: targets ? targets.protein_target : null,
      workouts: new Set(workouts.map((workout) => workout.logicalDay)).size,
    },
    daily,
  };
}

export const overview = userQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const toDay = parseInput(dayString, today);
    const userId = ctx.user._id;
    const profile = await getProfile(ctx, userId);
    const targets = profile ? targetsFromProfile(profile) : null;
    const history = await recentScanDocs(ctx, userId, SCAN_HISTORY_LIMIT);
    const latest = history[0] ?? null;
    const previous = history[1] ?? null;
    if (!latest) {
      const recent = await periodAdherence(
        ctx,
        userId,
        targets,
        shiftDay(toDay, -13),
        toDay,
      );
      return {
        latest: null,
        previous: null,
        delta: null,
        history: [],
        ...recent,
      };
    }
    const delta = previous
      ? {
          days: Math.max(
            1,
            Math.round((latest.takenAt - previous.takenAt) / 86_400_000),
          ),
          weightKg: diff(latest.weightKg, previous.weightKg),
          skeletalMuscleKg: diff(
            latest.skeletalMuscleKg,
            previous.skeletalMuscleKg,
          ),
          bodyFatKg: diff(latest.bodyFatKg, previous.bodyFatKg),
          bodyFatPct: diff(latest.bodyFatPct, previous.bodyFatPct),
        }
      : null;
    const fromDay = logicalDayOf(
      new Date((previous ?? latest).takenAt),
      dayConfigOf(profile),
    );
    const window = await periodAdherence(ctx, userId, targets, fromDay, toDay);
    return {
      latest,
      previous,
      delta,
      history: [...history].reverse(),
      ...window,
    };
  },
});

export const latestTakenAt = userQuery({
  args: {},
  handler: async (ctx) => {
    const [latest] = await recentScanDocs(ctx, ctx.user._id, 1);
    return latest?.takenAt ?? null;
  },
});

export const recent = userQuery({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) =>
    recentScanDocs(
      ctx,
      ctx.user._id,
      Math.min(Math.max(Math.floor(limit), 1), RECENT_SCANS_MAX),
    ),
});

function existingScanOf(scan: Doc<"bodyScans">) {
  return {
    id: scan._id,
    takenAt: new Date(scan.takenAt).toISOString(),
    importedAt: new Date(scan.createdAt).toISOString(),
    weightKg: scan.weightKg ?? null,
    bodyFatPct: scan.bodyFatPct ?? null,
    skeletalMuscleKg: scan.skeletalMuscleKg ?? null,
  };
}

async function insertScan(
  ctx: UserMutationCtx,
  scan: ScanInput,
): Promise<Id<"bodyScans">> {
  const { taken_at, ...fields } = scan;
  return await ctx.db.insert("bodyScans", {
    userId: ctx.user._id,
    createdAt: Date.now(),
    takenAt: scanDateMs(taken_at),
    ...scanFieldsOf(fields),
  });
}

export const generateUploadUrl = userMutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const visionAvailable = userQuery({
  args: {},
  handler: async () => visionConfigOf(env) !== null,
});

export const commit = userMutation({
  args: { scan: scanArg },
  handler: async (ctx, args) => {
    const scan = parseInput(scanInput, args.scan);
    const existing = await scanAt(ctx, ctx.user._id, scanDateMs(scan.taken_at));
    if (existing) {
      return {
        status: "duplicate" as const,
        existing: existingScanOf(existing),
      };
    }
    return { status: "saved" as const, scanId: await insertScan(ctx, scan) };
  },
});

export const resolveDuplicate = userMutation({
  args: {
    scan: scanArg,
    mode: v.union(v.literal("replace"), v.literal("new")),
    scanId: v.optional(v.id("bodyScans")),
  },
  handler: async (ctx, args) => {
    const scan = parseInput(scanInput, args.scan);
    if (args.mode === "new") return await insertScan(ctx, scan);
    if (!args.scanId) throw new Error("Missing the scan to replace");
    const current = await requireLiveOwned(ctx, args.scanId, ctx.user._id);
    const { taken_at, ...fields } = scan;
    await ctx.db.replace("bodyScans", current._id, {
      userId: current.userId,
      createdAt: current.createdAt,
      legacyId: current.legacyId,
      takenAt: scanDateMs(taken_at),
      ...scanFieldsOf(fields),
    });
    return current._id;
  },
});

export const insertImported = internalUserMutation({
  args: { scans: v.array(scanArg) },
  handler: async (ctx, args) => {
    const scans = args.scans.map((scan) => parseInput(importedScanInput, scan));
    const cfg = dayConfigOf(await getProfile(ctx, ctx.user._id));
    const existing = liveOnly(
      await ctx.db
        .query("bodyScans")
        .withIndex("by_user_taken", (q) => q.eq("userId", ctx.user._id))
        .collect(),
    );
    const existingDays = new Set(
      existing.map((scan) => logicalDayOf(new Date(scan.takenAt), cfg)),
    );
    const fresh = scans.filter((scan) => !existingDays.has(scan.taken_at));
    const now = Date.now();
    for (const { taken_at, ...fields } of fresh) {
      await ctx.db.insert("bodyScans", {
        userId: ctx.user._id,
        createdAt: now,
        takenAt: noonOfDayMs(taken_at),
        ...importedScanFieldsOf(fields),
      });
    }
    return fresh.length;
  },
});
