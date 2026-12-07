import type { GenericDatabaseReader } from "convex/server";
import {
  aliasRejection,
  type AliasRejection,
  type AliasSource,
} from "@/lib/catalogMatch/aliasGuard";
import type {
  AliasEntry,
  MatchableItem,
} from "@/lib/catalogMatch/catalogMatcher";
import { aliasKey } from "@/lib/catalogMatch/matchTokens";
import { MAX_PORTIONS } from "@/lib/constants";
import { hasMacros, kcalOf } from "@/lib/macros";
import { matchesAllTerms, normalizeSearch, sameItemName } from "@/lib/search";
import { scaledSizeName, sizeVariantKey } from "@/lib/sizeName";
import { round } from "@/lib/utils";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { firstLive, isLive, liveOnly } from "./tombstones";
import type { UserMutationCtx } from "./writeContext";

type Reader = GenericDatabaseReader<DataModel>;

export interface CatalogEntry extends MatchableItem {
  protein_g: number | null;
  fat_g: number | null;
  carbs_g: number | null;
  alcohol_g: number;
  fat_quality: string | null;
  archived: boolean;
}

export function catalogEntry(item: Doc<"catalogItems">): CatalogEntry {
  return {
    id: item._id,
    name: item.name,
    place: item.place ?? null,
    protein_g: item.proteinG ?? null,
    fat_g: item.fatG ?? null,
    carbs_g: item.carbsG ?? null,
    alcohol_g: item.alcoholG,
    fat_quality: item.fatQuality ?? null,
    archived: item.archived,
  };
}

export function byNameThenId(a: Doc<"catalogItems">, b: Doc<"catalogItems">) {
  return a.name.localeCompare(b.name) || a._id.localeCompare(b._id);
}

export async function activeItems(
  db: Reader,
  userId: Id<"users">,
): Promise<Doc<"catalogItems">[]> {
  return liveOnly(
    await db
      .query("catalogItems")
      .withIndex("by_user_archived", (q) =>
        q.eq("userId", userId).eq("archived", false),
      )
      .collect(),
  );
}

export async function findActiveItem(
  db: Reader,
  userId: Id<"users">,
  itemId: string,
): Promise<Doc<"catalogItems"> | null> {
  const id = db.normalizeId("catalogItems", itemId);
  if (!id) return null;
  const item = await db.get("catalogItems", id);
  return item && isLive(item) && item.userId === userId && !item.archived
    ? item
    : null;
}

export async function liveAliases(
  db: Reader,
  userId: Id<"users">,
  items: readonly Doc<"catalogItems">[],
): Promise<AliasEntry[]> {
  const active = new Set<string>(items.map((item) => item._id));
  const aliases = liveOnly(
    await db
      .query("catalogAliases")
      .withIndex("by_user_alias", (q) => q.eq("userId", userId))
      .collect(),
  );
  return aliases
    .filter((alias) => active.has(alias.itemId))
    .map((alias) => ({ item_id: alias.itemId, alias_norm: alias.aliasNorm }));
}

export interface ResolvedMeal {
  catalog_item_id: Id<"catalogItems">;
  name: string;
  place: string | null;
  portions: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
  kcal: number;
  fat_quality: string | null;
}

export type ResolveFailure =
  "bad_portions" | "not_found" | "name_mismatch" | "no_macros";

export type ResolveResult =
  | { ok: true; meal: ResolvedMeal }
  | { ok: false; reason: ResolveFailure; error: string };

export interface ResolveInput {
  itemId: string;
  itemName?: string;
  portions?: number;
}

function confidentNameMatch(given: string, stored: string): boolean {
  const strip = (value: string) => normalizeSearch(value).replace(/\s+/g, "");
  if (strip(given) === strip(stored)) return true;
  const words = given.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  return matchesAllTerms(stored, given);
}

async function findUniqueByName(
  db: Reader,
  userId: Id<"users">,
  itemName: string,
): Promise<Doc<"catalogItems"> | null> {
  const matches = (await activeItems(db, userId)).filter(
    (item) =>
      hasMacros(catalogEntry(item)) && confidentNameMatch(itemName, item.name),
  );
  return matches.length === 1 ? matches[0] : null;
}

export async function resolveCatalogMeal(
  db: Reader,
  userId: Id<"users">,
  input: ResolveInput,
): Promise<ResolveResult> {
  const portions = input.portions ?? 1;
  if (!(portions > 0) || portions > MAX_PORTIONS) {
    return {
      ok: false,
      reason: "bad_portions",
      error: `Portions must be between 0 and ${MAX_PORTIONS}.`,
    };
  }
  const item =
    (await findActiveItem(db, userId, input.itemId)) ??
    (input.itemName
      ? await findUniqueByName(db, userId, input.itemName)
      : null);
  if (!item) {
    return { ok: false, reason: "not_found", error: "Catalog item not found" };
  }
  if (input.itemName && !sameItemName(input.itemName, item.name)) {
    return {
      ok: false,
      reason: "name_mismatch",
      error:
        "The id and the name do not refer to the same catalog item. Search the catalog again and use a matching pair.",
    };
  }
  const entry = catalogEntry(item);
  if (!hasMacros(entry)) {
    return {
      ok: false,
      reason: "no_macros",
      error: `${item.name} has no macros recorded yet, so it cannot be logged. Ask the user for them or offer to fill them in on the catalog item.`,
    };
  }
  const scaled = {
    protein_g: round(entry.protein_g * portions),
    fat_g: round(entry.fat_g * portions),
    carbs_g: round(entry.carbs_g * portions),
    alcohol_g: round(entry.alcohol_g * portions),
  };
  return {
    ok: true,
    meal: {
      catalog_item_id: item._id,
      name: scaledSizeName(item.name, portions),
      place: entry.place,
      portions,
      ...scaled,
      kcal: round(kcalOf(scaled)),
      fat_quality: entry.fat_quality,
    },
  };
}

export interface SizeVariant {
  id: Id<"catalogItems">;
  name: string;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
  kcal: number;
}

export async function sizeVariantsOf(
  db: Reader,
  userId: Id<"users">,
  item: { id: string; name: string },
): Promise<SizeVariant[]> {
  const key = sizeVariantKey(item.name);
  if (!key || key === normalizeSearch(item.name)) return [];
  return (await activeItems(db, userId)).flatMap((row) => {
    if (row._id === item.id) return [];
    const rowKey = sizeVariantKey(row.name);
    if (rowKey !== key || rowKey === normalizeSearch(row.name)) return [];
    const entry = catalogEntry(row);
    if (!hasMacros(entry)) return [];
    return [
      {
        id: row._id,
        name: row.name,
        protein_g: entry.protein_g,
        fat_g: entry.fat_g,
        carbs_g: entry.carbs_g,
        alcohol_g: entry.alcohol_g,
        kcal: round(kcalOf(entry)),
      },
    ];
  });
}

export type AliasOutcome =
  { saved: true; alias: string } | { saved: false; reason: AliasRejection };

export async function saveGuardedAlias(
  ctx: UserMutationCtx,
  itemId: Id<"catalogItems">,
  term: string,
  source: AliasSource,
): Promise<AliasOutcome> {
  const userId = ctx.user._id;
  const items = (await activeItems(ctx.db, userId)).map(catalogEntry);
  const rejection = aliasRejection(term, itemId, items, source);
  if (rejection) return { saved: false, reason: rejection };
  const alias = aliasKey(term);
  const now = Date.now();
  const existing = firstLive(
    await ctx.db
      .query("catalogAliases")
      .withIndex("by_user_alias", (q) =>
        q.eq("userId", userId).eq("aliasNorm", alias),
      )
      .collect(),
  );
  if (existing) {
    await ctx.db.patch("catalogAliases", existing._id, {
      itemId,
      source,
      createdAt: now,
    });
  } else {
    await ctx.db.insert("catalogAliases", {
      userId,
      itemId,
      aliasNorm: alias,
      source,
      createdAt: now,
    });
  }
  return { saved: true, alias };
}
