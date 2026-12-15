import type { WithoutSystemFields } from "convex/server";
import { ConvexError } from "convex/values";
import { dayConfig, todayLogicalDay, type DayConfig } from "@/lib/dates";
import { SEED_CATALOG } from "@/lib/seedData";
import type { Targets } from "@/lib/targets";
import { resolveWriteDay } from "@/lib/writeDay";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { firstLive } from "./tombstones";
import { withKeys } from "./embeddedKeys";

export const PROFILE_DEFAULTS = {
  sex: "male",
  timezone: "Asia/Ho_Chi_Minh",
  dayCutoffHour: 4,
} as const;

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

function seedItems(
  userId: Id<"users">,
  now: number,
): WithoutSystemFields<Doc<"catalogItems">>[] {
  return SEED_CATALOG.map((item) => ({
    userId,
    createdAt: now,
    updatedAt: now,
    name: item.name,
    place: item.place,
    proteinG: item.protein_g,
    fatG: item.fat_g,
    carbsG: item.carbs_g,
    alcoholG: 0,
    fatQuality: item.fat_quality,
    notes: item.notes,
    isComposable: item.is_composable,
    archived: false,
    delivery: false,
    dinnerOnly: false,
    components: withKeys(item.components ?? []).map(
      ({ value: component, key }, sort) => ({
        key,
        name: component.name,
        groupName: component.group_name,
        proteinG: component.protein_g,
        fatG: component.fat_g,
        carbsG: component.carbs_g,
        alcoholG: 0,
        fatQuality: component.fat_quality,
        sort,
      }),
    ),
    timesLogged: 0,
  }));
}

export async function seedNewUser(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  if (await getProfile(ctx, userId)) return;
  const now = Date.now();
  for (const item of seedItems(userId, now)) {
    await ctx.db.insert("catalogItems", item);
  }
  await ctx.db.insert("profiles", {
    userId,
    ...PROFILE_DEFAULTS,
    seededAt: now,
    createdAt: now,
    updatedAt: now,
  });
}
