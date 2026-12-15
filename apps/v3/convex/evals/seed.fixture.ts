import type { WithoutSystemFields } from "convex/server";
import { v } from "convex/values";
import { shiftDay } from "@/lib/dates";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internalSystemMutation } from "../functions";
import { coachToday } from "../model/coachContext";
import { withHistory } from "../model/history";
import { getProfile } from "../model/profiles";
import type { UserMutationCtx } from "../model/writeContext";
import type { SeedPayload } from "./seedPlan.fixture";

export interface SeedResult {
  today: string;
  itemIds: Record<string, string>;
}

const SEED_MEAL_SPACING_MS = 60_000;

type Insertable<T extends "catalogItems" | "meals"> = WithoutSystemFields<
  Doc<T>
>;

async function clearSeedCatalog(ctx: MutationCtx, userId: Id<"users">) {
  const items = await ctx.db
    .query("catalogItems")
    .withIndex("by_user_archived", (q) => q.eq("userId", userId))
    .collect();
  for (const item of items) await ctx.db.delete("catalogItems", item._id);
}

async function applyProfile(
  ctx: MutationCtx,
  userId: Id<"users">,
  fields: Record<string, unknown>,
): Promise<Doc<"profiles">> {
  const profile = await getProfile(ctx, userId);
  if (!profile) throw new Error("the eval user has no profile");
  await ctx.db.patch("profiles", profile._id, fields);
  const patched = await ctx.db.get("profiles", profile._id);
  if (!patched) throw new Error("the eval profile vanished");
  return patched;
}

async function insertCatalog(
  ctx: UserMutationCtx,
  catalog: SeedPayload["catalog"],
): Promise<Record<string, Id<"catalogItems">>> {
  const ids: Record<string, Id<"catalogItems">> = {};
  for (const item of catalog) {
    ids[item.key] = await ctx.db.insert("catalogItems", {
      ...(item.fields as Omit<Insertable<"catalogItems">, "userId">),
      userId: ctx.user._id,
    });
  }
  return ids;
}

async function insertMeals(
  ctx: UserMutationCtx,
  meals: SeedPayload["meals"],
  itemIds: Record<string, Id<"catalogItems">>,
  today: string,
) {
  const start = Date.now() - meals.length * SEED_MEAL_SPACING_MS;
  for (const [index, meal] of meals.entries()) {
    await ctx.db.insert("meals", {
      ...(meal.fields as Omit<
        Insertable<"meals">,
        "userId" | "logicalDay" | "createdAt"
      >),
      userId: ctx.user._id,
      logicalDay: shiftDay(today, meal.dayOffset),
      createdAt: start + index * SEED_MEAL_SPACING_MS,
      catalogItemId: meal.itemKey ? itemIds[meal.itemKey] : undefined,
    });
  }
}

export const seedScenario = internalSystemMutation({
  args: { userId: v.id("users"), payload: v.any() },
  handler: async (ctx, { userId, payload }): Promise<SeedResult> => {
    const seed = payload as SeedPayload;
    const user = await ctx.db.get("users", userId);
    if (!user) throw new Error("the eval user does not exist");
    await clearSeedCatalog(ctx, userId);
    const profile = await applyProfile(ctx, userId, seed.profile);
    const today = coachToday(profile);
    const writer = withHistory(ctx, user);
    const now = Date.now();
    const itemIds = await insertCatalog(writer, seed.catalog);
    for (const alias of seed.aliases) {
      const itemId = itemIds[alias.itemKey];
      if (!itemId) continue;
      await writer.db.insert("catalogAliases", {
        userId,
        itemId,
        aliasNorm: alias.aliasNorm,
        source: alias.source,
        createdAt: now,
      });
    }
    for (const file of seed.memory) {
      await writer.db.insert("memoryFiles", {
        userId,
        path: file.path,
        content: file.content,
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const rule of seed.rules) {
      await writer.db.insert("userRules", {
        userId,
        key: rule.key,
        value: rule.value,
        active: true,
        createdAt: now,
      });
    }
    await insertMeals(writer, seed.meals, itemIds, today);
    return { today, itemIds };
  },
});
