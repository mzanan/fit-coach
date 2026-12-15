import { ConvexError, v } from "convex/values";
import { z } from "zod";
import {
  logEstimatedMealInput,
  logMealInput,
} from "@/lib/history/mealToolSchemas";
import { deleteMealInput, updateMealInput } from "@/lib/history/schemas";
import { kcalOf } from "@/lib/macros";
import { toMealDto } from "@/lib/mealDto";
import {
  catalogSwitchError,
  catalogSwitchPatch,
  mealEditPatch,
  mealRefError,
  type MealPatch,
} from "@/lib/mealEdit";
import { normalizeSearch } from "@/lib/search";
import { round } from "@/lib/utils";
import { dayString, fatQuality, macroNumber } from "@/lib/validation";
import {
  CLOSED_DAY_NOTE,
  duplicateMeal,
  duplicateMealCheck,
} from "@/lib/writeChecks";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { userMutation, userQuery, userWrite } from "./functions";
import {
  findActiveItem,
  resolveCatalogMeal,
  saveGuardedAlias,
} from "./model/catalog";
import { findDay } from "./model/days";
import {
  insertEstimatedMeal,
  insertMeal,
  insertResolvedMeal,
  loggedMeal,
  mealPatchFields,
  mealRow,
  mealsOfDay,
} from "./model/meals";
import { getLiveOwned, requireLiveOwned } from "./model/ownership";
import { writeOnce } from "./model/receipts";
import { softDelete } from "./model/tombstones";
import { parseInput } from "./model/validate";
import type { UserMutationCtx } from "./model/writeContext";

const RECENT_SCAN = 60;
const RECENT_LIMIT = 10;
const PROTEIN_DAYS_MAX = 31;

const appMealFields = z.object({
  category: z.string().min(1),
  fatQuality: fatQuality.optional(),
  proteinG: macroNumber,
  fatG: macroNumber,
  carbsG: macroNumber,
});

async function trackFirstMeal(ctx: UserMutationCtx): Promise<void> {
  const meals = await ctx.db
    .query("meals")
    .withIndex("by_user_created", (q) => q.eq("userId", ctx.user._id))
    .take(2);
  if (meals.length !== 1) return;
  await ctx.scheduler.runAfter(0, internal.analytics.capture, {
    event: "activated",
    distinctId: ctx.user.analyticsConsent ? ctx.user.clerkId : null,
  });
}

async function closedDayNote(
  ctx: UserMutationCtx,
  day: string,
): Promise<{ note?: string }> {
  const row = await findDay(ctx.db, ctx.user._id, day);
  return row?.closedAt ? { note: CLOSED_DAY_NOTE } : {};
}

async function ownedMeal(ctx: UserMutationCtx, id: string) {
  const mealId = ctx.db.normalizeId("meals", id);
  return mealId ? await getLiveOwned(ctx, mealId, ctx.user._id) : null;
}

function anyOily(
  qualities: (string | undefined)[],
): "clean" | "oily" | undefined {
  if (qualities.some((quality) => quality === "oily")) return "oily";
  if (qualities.some((quality) => quality === "clean")) return "clean";
  return undefined;
}

export const recent = userQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("meals")
      .withIndex("by_user_created", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .take(RECENT_SCAN);
    const seen = new Set<string>();
    const deduped: Doc<"meals">[] = [];
    for (const row of rows) {
      if (row.deletedAt !== undefined) continue;
      const key = row.catalogItemId ?? `manual:${normalizeSearch(row.name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(row);
    }
    return deduped.slice(0, RECENT_LIMIT);
  },
});

export const proteinByDay = userQuery({
  args: { days: v.array(v.string()) },
  handler: async (ctx, { days }) => {
    if (days.length > PROTEIN_DAYS_MAX) {
      throw new ConvexError(`Pass at most ${PROTEIN_DAYS_MAX} days.`);
    }
    const totals = await Promise.all(
      days.map(async (day) => {
        const meals = await mealsOfDay(ctx.db, ctx.user._id, day);
        return {
          day,
          meals: meals.length,
          protein_g: meals.reduce((sum, meal) => sum + meal.proteinG, 0),
        };
      }),
    );
    return totals
      .filter((total) => total.meals > 0)
      .map(({ day, protein_g }) => ({ day, protein_g }));
  },
});

export const addFromCatalog = userMutation({
  args: { itemId: v.string(), category: v.string(), day: v.string() },
  handler: async (ctx, args) => {
    const day = parseInput(dayString, args.day);
    const category = parseInput(z.string().min(1), args.category);
    const resolved = await resolveCatalogMeal(ctx.db, ctx.user._id, {
      itemId: args.itemId,
    });
    if (!resolved.ok) {
      return {
        ok: false as const,
        error:
          resolved.reason === "no_macros"
            ? "This item has no macros yet. Edit it in the catalog first."
            : resolved.error,
      };
    }
    const id = await insertResolvedMeal(ctx, resolved.meal, category, day);
    await trackFirstMeal(ctx);
    return { ok: true as const, id };
  },
});

export const addComposable = userMutation({
  args: {
    itemId: v.id("catalogItems"),
    componentKeys: v.array(v.string()),
    category: v.string(),
    day: v.string(),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const day = parseInput(dayString, args.day);
    const category = parseInput(z.string().min(1), args.category);
    const item = await requireLiveOwned(ctx, args.itemId, ctx.user._id);
    const picked = new Set(args.componentKeys);
    const components = item.components.filter((component) =>
      picked.has(component.key),
    );
    if (!components.length)
      return { ok: false as const, error: "No components selected" };
    const totals = components.reduce(
      (acc, component) => ({
        proteinG: acc.proteinG + component.proteinG,
        fatG: acc.fatG + component.fatG,
        carbsG: acc.carbsG + component.carbsG,
      }),
      { proteinG: 0, fatG: 0, carbsG: 0 },
    );
    const id = await insertMeal(ctx, {
      logicalDay: day,
      category,
      name: args.name?.trim() || item.name,
      place: item.place,
      ...totals,
      alcoholG: 0,
      fatQuality: anyOily(components.map((component) => component.fatQuality)),
      catalogItemId: item._id,
    });
    await trackFirstMeal(ctx);
    return { ok: true as const, id };
  },
});

export const addManual = userMutation({
  args: {
    name: v.string(),
    place: v.optional(v.string()),
    category: v.string(),
    day: v.string(),
    fatQuality: v.optional(v.union(v.literal("clean"), v.literal("oily"))),
    proteinG: v.number(),
    fatG: v.number(),
    carbsG: v.number(),
  },
  handler: async (ctx, args) => {
    const day = parseInput(dayString, args.day);
    const fields = parseInput(appMealFields, args);
    const name = parseInput(z.string().trim().min(1), args.name);
    const id = await insertMeal(ctx, {
      logicalDay: day,
      category: fields.category,
      name,
      place: args.place?.trim() || undefined,
      proteinG: fields.proteinG,
      fatG: fields.fatG,
      carbsG: fields.carbsG,
      alcoholG: 0,
      fatQuality: fields.fatQuality ?? undefined,
    });
    await trackFirstMeal(ctx);
    return { ok: true as const, id };
  },
});

export const update = userMutation({
  args: {
    id: v.id("meals"),
    name: v.string(),
    category: v.string(),
    fatQuality: v.optional(v.union(v.literal("clean"), v.literal("oily"))),
    proteinG: v.number(),
    fatG: v.number(),
    carbsG: v.number(),
  },
  handler: async (ctx, args) => {
    const fields = parseInput(appMealFields, args);
    const name = parseInput(z.string().trim().min(1), args.name);
    const meal = await requireLiveOwned(ctx, args.id, ctx.user._id);
    await ctx.db.patch("meals", meal._id, {
      name,
      category: fields.category,
      proteinG: fields.proteinG,
      fatG: fields.fatG,
      carbsG: fields.carbsG,
      fatQuality: fields.fatQuality ?? undefined,
    });
  },
});

export const repeat = userMutation({
  args: { mealId: v.id("meals"), category: v.string(), day: v.string() },
  handler: async (ctx, args) => {
    const day = parseInput(dayString, args.day);
    const category = parseInput(z.string().min(1), args.category);
    const source = await requireLiveOwned(ctx, args.mealId, ctx.user._id);
    const id = await insertMeal(ctx, {
      logicalDay: day,
      category,
      name: source.name,
      place: source.place,
      proteinG: source.proteinG,
      fatG: source.fatG,
      carbsG: source.carbsG,
      alcoholG: source.alcoholG,
      fatQuality: source.fatQuality,
      catalogItemId: source.catalogItemId,
    });
    await trackFirstMeal(ctx);
    return { id };
  },
});

export const remove = userMutation({
  args: { id: v.id("meals") },
  handler: async (ctx, { id }) => {
    const meal = await getLiveOwned(ctx, id, ctx.user._id);
    if (meal) await softDelete(ctx, "meals", meal._id);
  },
});

export const logFromCatalogWrite = userWrite({
  args: {
    day: v.string(),
    input: v.any(),
    override: v.optional(
      v.object({ itemId: v.string(), itemName: v.string() }),
    ),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const day = parseInput(dayString, args.day);
    const input = parseInput(logMealInput, args.input);
    return await writeOnce(
      ctx,
      {
        idempotencyKey: args.idempotencyKey,
        tool: "log_meal",
        input: { ...input, day },
      },
      async () => {
        const resolved = await resolveCatalogMeal(ctx.db, ctx.user._id, {
          itemId: args.override?.itemId ?? input.item_id,
          itemName: args.override?.itemName ?? input.item_name,
          portions: input.portions,
        });
        if (!resolved.ok) return { logged: false, error: resolved.error };
        if (!input.confirmed) {
          const logged = (await mealsOfDay(ctx.db, ctx.user._id, day)).map(
            loggedMeal,
          );
          const repeated = duplicateMeal(logged, {
            category: input.category,
            catalogItemId: resolved.meal.catalog_item_id,
          });
          if (repeated) return duplicateMealCheck(repeated);
        }
        await insertResolvedMeal(ctx, resolved.meal, input.category, day);
        return {
          logged: true,
          ...(await closedDayNote(ctx, day)),
          meal: {
            name: resolved.meal.name,
            category: input.category,
            portions: resolved.meal.portions,
            protein_g: resolved.meal.protein_g,
            fat_g: resolved.meal.fat_g,
            carbs_g: resolved.meal.carbs_g,
            alcohol_g: resolved.meal.alcohol_g,
            kcal: resolved.meal.kcal,
          },
        };
      },
      (result) => result.logged === false,
    );
  },
});

export const logFromCatalog = userMutation(logFromCatalogWrite);

export const logEstimatedWrite = userWrite({
  args: {
    day: v.string(),
    input: v.any(),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const day = parseInput(dayString, args.day);
    const input = parseInput(logEstimatedMealInput, args.input);
    return await writeOnce(
      ctx,
      {
        idempotencyKey: args.idempotencyKey,
        tool: "log_estimated_meal",
        input: { ...input, day },
      },
      async () => {
        const basedOn = input.based_on_item_id
          ? await findActiveItem(ctx.db, ctx.user._id, input.based_on_item_id)
          : null;
        if (input.based_on_item_id && !basedOn) {
          return {
            logged: false,
            error:
              "based_on_item_id is not a catalog item. Use an id from search_catalog, or leave it out.",
          };
        }
        if (!input.confirmed) {
          const logged = (await mealsOfDay(ctx.db, ctx.user._id, day)).map(
            loggedMeal,
          );
          const repeated = duplicateMeal(logged, {
            category: input.category,
            name: input.name,
          });
          if (repeated) return duplicateMealCheck(repeated);
        }
        await insertEstimatedMeal(
          ctx,
          { ...input, place: basedOn?.place ?? null },
          input.category,
          day,
        );
        return {
          logged: true,
          estimated: true,
          ...(basedOn ? { based_on: basedOn.name } : {}),
          ...(await closedDayNote(ctx, day)),
          meal: {
            name: input.name,
            category: input.category,
            portions: 1,
            protein_g: round(input.protein_g),
            fat_g: round(input.fat_g),
            carbs_g: round(input.carbs_g),
            alcohol_g: round(input.alcohol_g),
            kcal: round(kcalOf(input)),
          },
        };
      },
      (result) => result.logged === false,
    );
  },
});

export const logEstimated = userMutation(logEstimatedWrite);

export const correctWrite = userWrite({
  args: { input: v.any(), idempotencyKey: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const input = parseInput(updateMealInput, args.input);
    return await writeOnce(
      ctx,
      { idempotencyKey: args.idempotencyKey, tool: "update_meal", input },
      async () => {
        const before = await ownedMeal(ctx, input.meal_id);
        const refError = mealRefError(before && mealRow(before), input);
        if (refError || !before) return { logged: false, error: refError };
        const switchError = catalogSwitchError(input);
        if (switchError) return { logged: false, error: switchError };
        let patch: MealPatch;
        if (input.catalog_item_id) {
          const resolved = await resolveCatalogMeal(ctx.db, ctx.user._id, {
            itemId: input.catalog_item_id,
            itemName: input.item_name,
            portions: input.portions,
          });
          if (!resolved.ok) return { logged: false, error: resolved.error };
          patch = catalogSwitchPatch(resolved.meal, input.category);
        } else {
          const edit = mealEditPatch(mealRow(before), input);
          if (!edit.ok) return { logged: false, error: edit.error };
          patch = edit.patch;
        }
        await ctx.db.patch("meals", before._id, mealPatchFields(patch));
        const after = await ctx.db.get("meals", before._id);
        if (!after)
          return { logged: false, error: `No meal with id ${input.meal_id}.` };
        const switchedItem: Id<"catalogItems"> | null =
          after.catalogItemId && after.catalogItemId !== before.catalogItemId
            ? after.catalogItemId
            : null;
        const alias =
          switchedItem && input.user_term
            ? await saveGuardedAlias(
                ctx,
                switchedItem,
                input.user_term,
                "correction",
              )
            : null;
        return {
          logged: true,
          day: input.day,
          before: toMealDto(mealRow(before)),
          meal: toMealDto(mealRow(after)),
          ...(alias?.saved ? { remembered_term: input.user_term } : {}),
        };
      },
      (result) => result.logged === false,
    );
  },
});

export const correct = userMutation(correctWrite);

export const removeLoggedWrite = userWrite({
  args: { input: v.any(), idempotencyKey: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const input = parseInput(deleteMealInput, args.input);
    return await writeOnce(
      ctx,
      { idempotencyKey: args.idempotencyKey, tool: "delete_meal", input },
      async () => {
        const meal = await ownedMeal(ctx, input.meal_id);
        const refError = mealRefError(meal && mealRow(meal), input);
        if (refError || !meal) return { logged: false, error: refError };
        await softDelete(ctx, "meals", meal._id);
        return {
          logged: true,
          deleted: true,
          day: input.day,
          meal: toMealDto(mealRow(meal)),
        };
      },
      (result) => result.logged === false,
    );
  },
});

export const removeLogged = userMutation(removeLoggedWrite);
