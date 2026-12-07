"use client";

import type { Doc } from "@convex/_generated/dataModel";
import { useMemo, useState } from "react";

import {
  useMealMutations,
  type MealAdded,
} from "@/components/today/useMealMutations";
import type { ActionFailure } from "@/lib/actionResult";
import { hasMacros } from "@/lib/macros";
import { macrosOf } from "@/lib/mealFields";
import { normalizeSearch } from "@/lib/search";

export interface PickerItem {
  key: string;
  name: string;
  place: string | null;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  fat_quality: string | null;
  action: (
    category: string,
    day: string,
  ) => Promise<MealAdded | ActionFailure>;
}

export function useAddMeal({
  catalog,
  recents,
}: {
  catalog: Doc<"catalogItems">[];
  recents: Doc<"meals">[];
}) {
  const [query, setQuery] = useState("");
  const meals = useMealMutations();

  const simpleCatalog = useMemo(
    () => catalog.filter((c) => !c.isComposable && !c.archived),
    [catalog],
  );
  const catalogById = useMemo(
    () => new Map(catalog.map((c) => [c._id, c])),
    [catalog],
  );

  const recentItems = useMemo(() => {
    const items: PickerItem[] = [];
    for (const r of recents) {
      const repeat: PickerItem["action"] = (category, day) =>
        meals.repeat({ mealId: r._id, category, day });
      if (r.catalogItemId) {
        const item = catalogById.get(r.catalogItemId);
        if (!item || item.archived) continue;
        if (item.isComposable) {
          items.push({
            key: `recent:${r._id}`,
            name: r.name,
            place: r.place ?? null,
            protein_g: r.proteinG,
            fat_g: r.fatG,
            carbs_g: r.carbsG,
            fat_quality: r.fatQuality ?? null,
            action: repeat,
          });
        } else {
          items.push({
            key: `recent:${r._id}`,
            name: item.name,
            place: item.place ?? null,
            protein_g: r.proteinG,
            fat_g: r.fatG,
            carbs_g: r.carbsG,
            fat_quality: item.fatQuality ?? null,
            action: hasMacros(macrosOf(item))
              ? (category, day) =>
                  meals.addFromCatalog({ itemId: item._id, category, day })
              : repeat,
          });
        }
      } else {
        items.push({
          key: `recent:${r._id}`,
          name: r.name,
          place: r.place ?? null,
          protein_g: r.proteinG,
          fat_g: r.fatG,
          carbs_g: r.carbsG,
          fat_quality: r.fatQuality ?? null,
          action: repeat,
        });
      }
    }
    return items.slice(0, 6);
  }, [recents, catalogById, meals]);

  const recentCatalogIds = useMemo(
    () => new Set(recents.map((r) => r.catalogItemId).filter(Boolean)),
    [recents],
  );

  const catalogItems = useMemo(() => {
    return simpleCatalog
      .filter((c) => !recentCatalogIds.has(c._id) && hasMacros(macrosOf(c)))
      .map((c): PickerItem => ({
        key: `catalog:${c._id}`,
        name: c.name,
        place: c.place ?? null,
        protein_g: c.proteinG ?? 0,
        fat_g: c.fatG ?? 0,
        carbs_g: c.carbsG ?? 0,
        fat_quality: c.fatQuality ?? null,
        action: (category, day) =>
          meals.addFromCatalog({ itemId: c._id, category, day }),
      }));
  }, [simpleCatalog, recentCatalogIds, meals]);

  const q = normalizeSearch(query);
  const matches = (item: PickerItem) =>
    q === "" ||
    normalizeSearch(item.name).includes(q) ||
    normalizeSearch(item.place ?? "").includes(q);

  const filteredRecent = recentItems.filter(matches);
  const filteredCatalog = catalogItems.filter(matches);

  return {
    query,
    setQuery,
    recentItems: filteredRecent,
    catalogItems: filteredCatalog,
    isEmpty: recentItems.length === 0 && catalogItems.length === 0,
  };
}
