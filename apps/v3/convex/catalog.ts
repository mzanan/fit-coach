import { ConvexError, v } from "convex/values";
import { z } from "zod";
import {
  buildCatalogSearch,
  searchTerms,
} from "@/lib/catalogMatch/catalogSearch";
import { serializeClosedWeekdays } from "@/lib/mealFit";
import {
  autoCategory,
  autoDayType,
  closedWeekdays,
  companyOption,
  componentGroup,
  fatQuality,
  macroFields,
  optionalMacroFields,
} from "@/lib/validation";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./functions";
import {
  activeItems,
  byNameThenId,
  catalogEntry,
  liveAliases,
  resolveCatalogMeal,
  sizeVariantsOf,
} from "./model/catalog";
import { getLiveOwned, requireLiveOwned } from "./model/ownership";
import { softDelete } from "./model/tombstones";
import { parseInput } from "./model/validate";
import type { UserMutationCtx } from "./model/writeContext";
import { newKey } from "./model/embeddedKeys";

const BULK_MAX = 500;

const itemFields = z
  .object({
    name: z.string().trim().min(1),
    place: z.string().optional(),
    notes: z.string().optional(),
    fat_quality: fatQuality.optional(),
    delivery: z.boolean().default(false),
    dinner_only: z.boolean().default(false),
    company: companyOption.optional(),
    closed_weekdays: closedWeekdays.optional(),
    auto_day_type: autoDayType.optional(),
    auto_category: autoCategory.optional(),
    ...optionalMacroFields,
  })
  .refine((data) => !data.auto_day_type || Boolean(data.auto_category), {
    message: "auto_category is required when auto_day_type is set",
    path: ["auto_category"],
  });

const componentFields = z.object({
  name: z.string().trim().min(1),
  group_name: componentGroup,
  fat_quality: fatQuality.optional(),
  ...macroFields,
});

const idList = v.array(v.id("catalogItems"));

function storedFields(data: z.infer<typeof itemFields>) {
  return {
    name: data.name,
    place: data.place?.trim() || undefined,
    notes: data.notes?.trim() || undefined,
    proteinG: data.protein_g ?? undefined,
    fatG: data.fat_g ?? undefined,
    carbsG: data.carbs_g ?? undefined,
    fatQuality: data.fat_quality ?? undefined,
    delivery: data.delivery,
    dinnerOnly: data.dinner_only,
    company: data.company ?? undefined,
    closedWeekdays: serializeClosedWeekdays(data.closed_weekdays) ?? undefined,
    autoDayType: data.auto_day_type ?? undefined,
    autoCategory: data.auto_category ?? undefined,
    updatedAt: Date.now(),
  };
}

function storedComponent(
  data: z.infer<typeof componentFields>,
  sort: number,
  key: string,
) {
  return {
    key,
    name: data.name,
    groupName: data.group_name,
    proteinG: data.protein_g,
    fatG: data.fat_g,
    carbsG: data.carbs_g,
    alcoholG: 0,
    fatQuality: data.fat_quality ?? undefined,
    sort,
  };
}

async function ownedItems(
  ctx: UserMutationCtx,
  ids: Id<"catalogItems">[],
): Promise<Doc<"catalogItems">[]> {
  if (ids.length > BULK_MAX) {
    throw new ConvexError(`Pass at most ${BULK_MAX} items at a time.`);
  }
  const rows = await Promise.all(
    [...new Set(ids)].map((id) => getLiveOwned(ctx, id, ctx.user._id)),
  );
  return rows.filter((row): row is Doc<"catalogItems"> => row !== null);
}

async function archive(ctx: UserMutationCtx, items: Doc<"catalogItems">[]) {
  const now = Date.now();
  for (const item of items) {
    await ctx.db.patch("catalogItems", item._id, {
      archived: true,
      updatedAt: now,
    });
  }
  return { count: items.length };
}

async function remove(ctx: UserMutationCtx, items: Doc<"catalogItems">[]) {
  for (const item of items) await softDelete(ctx, "catalogItems", item._id);
  return { count: items.length };
}

async function composableItem(
  ctx: UserMutationCtx,
  itemId: Id<"catalogItems">,
) {
  const item = await requireLiveOwned(ctx, itemId, ctx.user._id);
  if (!item.isComposable) throw new ConvexError("Not found");
  return item;
}

function componentByKey(item: Doc<"catalogItems">, key: string) {
  const component = item.components.find((entry) => entry.key === key);
  if (!component) {
    throw new ConvexError("Not found");
  }
  return component;
}

function nextComponentSort(item: Doc<"catalogItems">): number {
  return item.components.reduce(
    (max, component) => Math.max(max, component.sort + 1),
    0,
  );
}

export const list = userQuery({
  args: {},
  handler: async (ctx) =>
    (await activeItems(ctx.db, ctx.user._id)).sort(byNameThenId),
});

export async function searchCatalogOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  queries: string[],
) {
  const docs = (await activeItems(ctx.db, userId)).sort(byNameThenId);
  const aliases = await liveAliases(ctx.db, userId, docs);
  const uses = new Map<string, number>(
    docs.map((doc) => [doc._id, doc.timesLogged]),
  );
  return buildCatalogSearch({
    terms: searchTerms(queries),
    items: docs.map(catalogEntry),
    aliases,
    uses,
  });
}

export const search = userQuery({
  args: { queries: v.array(v.string()) },
  handler: async (ctx, { queries }) =>
    searchCatalogOf(ctx, ctx.user._id, queries),
});

export const sizeVariants = userQuery({
  args: { id: v.string(), name: v.string() },
  handler: async (ctx, item) =>
    await sizeVariantsOf(ctx.db, ctx.user._id, item),
});

export const resolve = userQuery({
  args: {
    itemId: v.string(),
    itemName: v.optional(v.string()),
    portions: v.optional(v.number()),
  },
  handler: async (ctx, args) =>
    await resolveCatalogMeal(ctx.db, ctx.user._id, args),
});

export const create = userMutation({
  args: { input: v.any() },
  handler: async (ctx, args) => {
    const data = parseInput(itemFields, args.input);
    return await ctx.db.insert("catalogItems", {
      ...storedFields(data),
      userId: ctx.user._id,
      alcoholG: 0,
      isComposable: false,
      archived: false,
      components: [],
      timesLogged: 0,
      createdAt: Date.now(),
    });
  },
});

export const update = userMutation({
  args: { id: v.id("catalogItems"), input: v.any() },
  handler: async (ctx, args) => {
    const data = parseInput(itemFields, args.input);
    const item = await requireLiveOwned(ctx, args.id, ctx.user._id);
    await ctx.db.patch("catalogItems", item._id, storedFields(data));
  },
});

export const archiveOne = userMutation({
  args: { id: v.id("catalogItems") },
  handler: async (ctx, { id }) => {
    await archive(ctx, await ownedItems(ctx, [id]));
  },
});

export const bulkArchive = userMutation({
  args: { ids: idList },
  handler: async (ctx, { ids }) =>
    await archive(ctx, await ownedItems(ctx, ids)),
});

export const bulkRemove = userMutation({
  args: { ids: idList },
  handler: async (ctx, { ids }) =>
    await remove(ctx, await ownedItems(ctx, ids)),
});

export const clear = userMutation({
  args: { mode: v.union(v.literal("archive"), v.literal("delete")) },
  handler: async (ctx, { mode }) => {
    const items = await activeItems(ctx.db, ctx.user._id);
    return mode === "archive"
      ? await archive(ctx, items)
      : await remove(ctx, items);
  },
});

export const addComponent = userMutation({
  args: { itemId: v.id("catalogItems"), input: v.any() },
  handler: async (ctx, args) => {
    const data = parseInput(componentFields, args.input);
    const item = await composableItem(ctx, args.itemId);
    await ctx.db.patch("catalogItems", item._id, {
      components: [
        ...item.components,
        storedComponent(
          data,
          nextComponentSort(item),
          newKey(item.components.map((component) => component.key)),
        ),
      ],
      updatedAt: Date.now(),
    });
  },
});

export const updateComponent = userMutation({
  args: { itemId: v.id("catalogItems"), key: v.string(), input: v.any() },
  handler: async (ctx, args) => {
    const data = parseInput(componentFields, args.input);
    const item = await requireLiveOwned(ctx, args.itemId, ctx.user._id);
    componentByKey(item, args.key);
    await ctx.db.patch("catalogItems", item._id, {
      components: item.components.map((component) =>
        component.key === args.key
          ? storedComponent(data, component.sort, component.key)
          : component,
      ),
      updatedAt: Date.now(),
    });
  },
});

export const removeComponent = userMutation({
  args: { itemId: v.id("catalogItems"), key: v.string() },
  handler: async (ctx, args) => {
    const item = await requireLiveOwned(ctx, args.itemId, ctx.user._id);
    componentByKey(item, args.key);
    await ctx.db.patch("catalogItems", item._id, {
      components: item.components.filter(
        (component) => component.key !== args.key,
      ),
      updatedAt: Date.now(),
    });
  },
});
