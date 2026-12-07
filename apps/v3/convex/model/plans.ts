import { pickTargets, sameTargets } from "@/lib/planTargets";
import type { Targets } from "@/lib/targets";
import { todayLogicalDay } from "@/lib/dates";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { dayConfigOf, getProfile, targetsFromProfile } from "./profiles";
import { isLive } from "./tombstones";
import type { UserMutationCtx } from "./writeContext";

export function targetsOfPlan(plan: Doc<"plans">): Targets | null {
  return pickTargets({
    protein_target: plan.proteinTarget,
    fat_min: plan.fatMin,
    fat_max: plan.fatMax,
    fat_floor: plan.fatFloor,
    carbs_gym: plan.carbsGym,
    carbs_rest: plan.carbsRest,
    calories_target: plan.caloriesTarget,
    calories_rest: plan.caloriesRest,
  });
}

export function targetFieldsOf(targets: Targets) {
  return {
    proteinTarget: targets.protein_target,
    fatMin: targets.fat_min,
    fatMax: targets.fat_max,
    fatFloor: targets.fat_floor,
    carbsGym: targets.carbs_gym,
    carbsRest: targets.carbs_rest,
    caloriesTarget: targets.calories_target,
    caloriesRest: targets.calories_rest,
  };
}

export async function planFor(
  ctx: QueryCtx,
  userId: Id<"users">,
  day: string,
): Promise<Doc<"plans"> | null> {
  let current: Doc<"plans"> | null = null;
  for await (const plan of ctx.db
    .query("plans")
    .withIndex("by_user_from", (q) =>
      q.eq("userId", userId).lte("effectiveFrom", day),
    )
    .order("desc")) {
    if (!isLive(plan)) continue;
    if (current && plan.effectiveFrom < current.effectiveFrom) break;
    if (!current || plan.createdAt > current.createdAt) current = plan;
  }
  return current;
}

async function hasPlans(ctx: QueryCtx, userId: Id<"users">): Promise<boolean> {
  for await (const plan of ctx.db
    .query("plans")
    .withIndex("by_user_from", (q) => q.eq("userId", userId))) {
    if (isLive(plan)) return true;
  }
  return false;
}

export async function recordTargetsEdit(
  ctx: UserMutationCtx,
  today: string,
  targets: Targets,
): Promise<void> {
  const userId = ctx.user._id;
  if (!(await hasPlans(ctx, userId))) return;
  const current = await planFor(ctx, userId, today);
  if (current && sameTargets(targetsOfPlan(current), targets)) return;
  await ctx.db.insert("plans", {
    userId,
    createdAt: Date.now(),
    effectiveFrom: today,
    phase: current?.phase ?? "unspecified",
    kcalDelta: current?.kcalDelta,
    ...targetFieldsOf(targets),
    decision: "Targets edited directly.",
    reason:
      "Changed in the app or through set_targets, outside a recorded phase change.",
  });
}

export async function applyDuePlans(ctx: UserMutationCtx): Promise<boolean> {
  const profile = await getProfile(ctx, ctx.user._id);
  if (!profile) return false;
  const today = todayLogicalDay(dayConfigOf(profile));
  const current = await planFor(ctx, ctx.user._id, today);
  if (!current) return false;
  const target = targetsOfPlan(current);
  const before = targetsFromProfile(profile);
  if (!target || sameTargets(before, target)) return false;
  await ctx.db.patch("profiles", profile._id, {
    ...targetFieldsOf(target),
    updatedAt: Date.now(),
  });
  return true;
}
