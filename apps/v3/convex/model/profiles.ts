import { ConvexError } from "convex/values";
import { DAY_CUTOFF_DEFAULT } from "@/lib/constants";
import { dayConfig, todayLogicalDay, type DayConfig } from "@/lib/dates";
import type { Targets } from "@/lib/targets";
import { resolveWriteDay } from "@/lib/writeDay";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { firstLive } from "./tombstones";

export async function getProfile(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"profiles"> | null> {
  return firstLive(
    await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  );
}

export async function requireProfile(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"profiles">> {
  const profile = await getProfile(ctx, userId);
  if (!profile) throw new ConvexError("Profile not set up yet");
  return profile;
}

export function dayConfigOf(profile: Doc<"profiles"> | null): DayConfig {
  return dayConfig({
    timezone: profile?.timezone,
    day_cutoff_hour: profile?.dayCutoffHour,
  });
}

export async function todayOfUser(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string> {
  return todayLogicalDay(dayConfigOf(await getProfile(ctx, userId)));
}

export async function writeDayOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  requested: string | undefined,
): Promise<string> {
  const target = resolveWriteDay(requested, await todayOfUser(ctx, userId));
  if (!target.ok) throw new ConvexError(target.error);
  return target.day;
}

export function targetsFromProfile(profile: Doc<"profiles">): Targets | null {
  const targets = {
    protein_target: profile.proteinTarget,
    fat_min: profile.fatMin,
    fat_max: profile.fatMax,
    fat_floor: profile.fatFloor,
    carbs_gym: profile.carbsGym,
    carbs_rest: profile.carbsRest,
    calories_target: profile.caloriesTarget,
    calories_rest: profile.caloriesRest,
  };
  const complete = Object.values(targets).every(
    (value) => typeof value === "number" && Number.isFinite(value),
  );
  return complete ? (targets as Targets) : null;
}

export async function createProfile(
  ctx: MutationCtx,
  userId: Id<"users">,
  timezone: string | undefined,
): Promise<void> {
  if (await getProfile(ctx, userId)) return;
  const now = Date.now();
  await ctx.db.insert("profiles", {
    userId,
    timezone,
    dayCutoffHour: DAY_CUTOFF_DEFAULT,
    createdAt: now,
    updatedAt: now,
  });
}

export async function fillMissingTimezone(
  ctx: MutationCtx,
  userId: Id<"users">,
  timezone: string | undefined,
): Promise<void> {
  if (!timezone) return;
  const profile = await getProfile(ctx, userId);
  if (profile && !profile.timezone) {
    await ctx.db.patch("profiles", profile._id, {
      timezone,
      updatedAt: Date.now(),
    });
  }
}
