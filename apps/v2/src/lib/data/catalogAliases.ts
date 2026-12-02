import "server-only";

import { and, eq } from "drizzle-orm";

import { aliasRejection, type AliasRejection, type AliasSource } from "@/lib/catalogMatch/aliasGuard";
import type { AliasEntry } from "@/lib/catalogMatch/catalogMatcher";
import { aliasKey } from "@/lib/catalogMatch/matchTokens";
import { db, schema } from "@/lib/db";
import { newId } from "@/lib/utils";

const { catalog_aliases, catalog_items } = schema;

export async function listLiveAliases(userId: string): Promise<AliasEntry[]> {
  return db
    .select({ item_id: catalog_aliases.item_id, alias_norm: catalog_aliases.alias_norm })
    .from(catalog_aliases)
    .innerJoin(catalog_items, eq(catalog_items.id, catalog_aliases.item_id))
    .where(and(eq(catalog_aliases.user_id, userId), eq(catalog_items.archived, false)));
}

async function liveItems(userId: string) {
  return db
    .select({ id: catalog_items.id, name: catalog_items.name, place: catalog_items.place })
    .from(catalog_items)
    .where(and(eq(catalog_items.user_id, userId), eq(catalog_items.archived, false)));
}

export type AliasOutcome = { saved: true; alias: string } | { saved: false; reason: AliasRejection };

export async function saveGuardedAlias(
  userId: string,
  itemId: string,
  term: string,
  source: AliasSource,
): Promise<AliasOutcome> {
  const rejection = aliasRejection(term, itemId, await liveItems(userId), source);
  if (rejection) return { saved: false, reason: rejection };
  const alias = aliasKey(term);
  const now = new Date();
  await db
    .insert(catalog_aliases)
    .values({ id: newId(), user_id: userId, item_id: itemId, alias_norm: alias, source, created_at: now })
    .onConflictDoUpdate({
      target: [catalog_aliases.user_id, catalog_aliases.alias_norm],
      set: { item_id: itemId, source, created_at: now },
    });
  return { saved: true, alias };
}
