import "server-only";

import { count, eq } from "drizzle-orm";

import type { CatalogMatcher, MatchLabel } from "@/lib/catalogMatch/catalogMatcher";
import { lexicalCatalogMatcher, rankCandidates } from "@/lib/catalogMatch/lexicalMatcher";
import { getCatalog } from "@/lib/data/catalog";
import { listLiveAliases } from "@/lib/data/catalogAliases";
import { db, schema } from "@/lib/db";
import { hasMacros } from "@/lib/macros";
import { sizeVariantKey } from "@/lib/sizeName";

const { meals } = schema;

const CATALOG_RESULTS = 8;
const CATALOG_SAMPLE = 12;
const MAX_QUERY_TERMS = 12;

async function usageCounts(userId: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: meals.catalog_item_id, uses: count() })
    .from(meals)
    .where(eq(meals.user_id, userId))
    .groupBy(meals.catalog_item_id);
  return new Map(
    rows
      .filter((row): row is { id: string; uses: number } => Boolean(row.id))
      .map((row) => [row.id, row.uses]),
  );
}

function byUsage<T extends { id: string }>(
  items: T[],
  uses: Map<string, number>,
): T[] {
  return [...items].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
}

const LABELS_NOTE =
  "Each item's `match` says how it relates to the terms: `alias` is a nickname the user confirmed for that item, `strong` means every word of a term is in the item's name, `partial` means only some words are, so it is another dish or a variant unless the user named exactly it. Log an `alias` or `strong` item for the food the user named. Never log a `partial` item as if it were what they named. If the user described a change the item's name does not carry (with X instead of Y, without X, extra X), it is a modified dish even when the label is `strong`: estimate it with log_estimated_meal and pass that item's id as based_on_item_id.";

function placeCounts<T extends { place: string | null }>(
  items: T[],
): { place: string; items: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const place = item.place?.trim() || "No place";
    counts.set(place, (counts.get(place) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([place, count]) => ({ place, items: count }))
    .sort((a, b) => b.items - a.items);
}

function spreadByPlace<T extends { place: string | null }>(
  items: T[],
  limit: number,
): T[] {
  const byPlace = new Map<string, T[]>();
  for (const item of items) {
    const place = item.place?.trim() || "No place";
    const list = byPlace.get(place) ?? [];
    list.push(item);
    byPlace.set(place, list);
  }
  const queues = [...byPlace.values()];
  const picked: T[] = [];
  let round = 0;
  while (picked.length < limit && queues.some((q) => q.length > round)) {
    for (const queue of queues) {
      if (picked.length >= limit) break;
      const item = queue[round];
      if (item) picked.push(item);
    }
    round += 1;
  }
  return picked;
}

export interface CatalogSearchResult {
  query_matched: boolean;
  best_match: MatchLabel | "none";
  catalog_size: number;
  items_with_macros: number;
  places: { place: string; items: number }[];
  note: string | undefined;
  items: {
    id: string;
    name: string;
    place: string | null;
    protein_g: number | null;
    fat_g: number | null;
    carbs_g: number | null;
    alcohol_g: number;
    fat_quality: string | null;
    match: MatchLabel | "sample";
    matched_term: string | undefined;
    times_logged: number;
  }[];
}

export async function searchCatalog(
  userId: string,
  queries: string[],
  matcher: CatalogMatcher = lexicalCatalogMatcher,
): Promise<CatalogSearchResult> {
  const terms = queries
    .slice(0, MAX_QUERY_TERMS)
    .map((query) => query.trim())
    .filter(Boolean);
  const items = (await getCatalog(userId)).filter((item) => !item.archived);
  const [uses, aliases] = await Promise.all([usageCounts(userId), listLiveAliases(userId)]);
  const candidates = rankCandidates(matcher.match(terms, items, aliases), uses);
  const byId = new Map(items.map((item) => [item.id, item]));
  const candidateOf = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const hits = candidates.flatMap((candidate) => {
    const item = byId.get(candidate.id);
    return item ? [item] : [];
  });
  const matched = hits.length > 0;
  const bestMatch = candidates[0]?.label ?? "none";
  const usableHits = hits.filter(hasMacros);
  const withMacros = items.filter(hasMacros);
  const sample = spreadByPlace(
    byUsage(withMacros.length ? withMacros : items, uses),
    CATALOG_SAMPLE,
  );
  const chosen = matched
    ? [
        ...[...usableHits, ...hits.filter((item) => !hasMacros(item))].slice(
          0,
          CATALOG_RESULTS,
        ),
        ...(usableHits.length ? [] : sample),
      ]
    : sample;
  const chosenUsable = chosen.filter(hasMacros).length;
  console.info(
    `coach: search_catalog ${JSON.stringify(terms)} -> ${hits.length} hits (${usableHits.length} usable, best ${bestMatch}) of ${items.length}, returning ${chosen.length}`,
  );
  const bestCoverage = candidates[0]?.coverage;
  const primaryUsable = usableHits.filter((item) => {
    const candidate = candidateOf.get(item.id);
    return candidate?.label === bestMatch && candidate.coverage === bestCoverage;
  });
  const sameFood =
    bestMatch !== "partial" &&
    primaryUsable.length > 1 &&
    new Set(primaryUsable.map((item) => sizeVariantKey(item.name))).size === 1;
  const baseNote = !items.length
    ? "The user's catalog is empty. Tell them so and offer to add items; do not name any food as if it were saved."
    : !chosenUsable
      ? "None of these items has recorded macros, and neither does anything else in the catalog. Say that plainly and offer to fill the macros in; never invent numbers or a dish."
      : !matched
        ? "Nothing matched those terms (best_match none), so these are a sample of the catalog across the user's places. Suggest from them; do not say the catalog is empty or that you found nothing. To log the food, estimate it with log_estimated_meal."
        : sameFood
          ? `The items with match "${bestMatch}" are the SAME food at different sizes. To log it you need the amount the user ate: if they did not say it, ask how much they ate as an open question, never offering these sizes as the only choices. Then call log_meal with one of these items and portions = amount / item size (150 g with the 100G item is portions 1.5).`
          : usableHits.length
            ? undefined
            : "The matched items have no recorded macros, and a sample of items WITH macros from the rest of the catalog follows them. Suggest from those.";
  const note = [baseNote, matched ? LABELS_NOTE : undefined].filter(Boolean).join(" ") || undefined;
  return {
    query_matched: matched,
    best_match: bestMatch,
    catalog_size: items.length,
    items_with_macros: withMacros.length,
    places: placeCounts(items),
    note,
    items: chosen.map((item) => {
      const candidate = candidateOf.get(item.id);
      return {
        id: item.id,
        name: item.name,
        place: item.place,
        protein_g: item.protein_g,
        fat_g: item.fat_g,
        carbs_g: item.carbs_g,
        alcohol_g: item.alcohol_g,
        fat_quality: item.fat_quality,
        match: candidate?.label ?? ("sample" as const),
        matched_term: candidate?.term,
        times_logged: uses.get(item.id) ?? 0,
      };
    }),
  };
}
