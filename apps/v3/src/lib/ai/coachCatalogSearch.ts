import "server-only";

import { count, eq } from "drizzle-orm";

import type { CatalogMatcher } from "@/lib/catalogMatch/catalogMatcher";
import {
  buildCatalogSearch,
  searchTerms,
  type CatalogSearchResult,
} from "@/lib/catalogMatch/catalogSearch";
import { lexicalCatalogMatcher } from "@/lib/catalogMatch/lexicalMatcher";
import { getCatalog } from "@/lib/data/catalog";
import { listLiveAliases } from "@/lib/data/catalogAliases";
import { db, schema } from "@/lib/db";

export type { CatalogSearchResult } from "@/lib/catalogMatch/catalogSearch";

const { meals } = schema;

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

export async function searchCatalog(
  userId: string,
  queries: string[],
  matcher: CatalogMatcher = lexicalCatalogMatcher,
): Promise<CatalogSearchResult> {
  const terms = searchTerms(queries);
  const items = (await getCatalog(userId)).filter((item) => !item.archived);
  const [uses, aliases] = await Promise.all([
    usageCounts(userId),
    listLiveAliases(userId),
  ]);
  const result = buildCatalogSearch({ terms, items, aliases, uses, matcher });
  console.info(
    `coach: search_catalog ${JSON.stringify(terms)} -> best ${result.best_match} of ${items.length}, returning ${result.items.length}`,
  );
  return result;
}
