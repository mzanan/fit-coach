"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useMemo } from "react";

import type { CatalogComponentFormValues } from "@/components/catalog/CatalogComponentForm";
import type { CatalogFormValues } from "@/components/catalog/CatalogForm";

type ItemId = Id<"catalogItems">;

function itemInput(v: CatalogFormValues, composable: boolean) {
  return {
    name: v.name,
    place: v.place || undefined,
    notes: v.notes || undefined,
    fat_quality: v.fat_quality || null,
    protein_g: composable ? null : v.protein_g,
    fat_g: composable ? null : v.fat_g,
    carbs_g: composable ? null : v.carbs_g,
    delivery: v.delivery,
    dinner_only: v.dinner_only,
    company: v.company || null,
    closed_weekdays: v.closed_weekdays,
    auto_day_type: v.auto_day_type || null,
    auto_category: v.auto_category || null,
  };
}

function componentInput(v: CatalogComponentFormValues) {
  return {
    name: v.name,
    group_name: v.group_name,
    fat_quality: v.fat_quality || null,
    protein_g: v.protein_g,
    fat_g: v.fat_g,
    carbs_g: v.carbs_g,
  };
}

export function useCatalogMutations() {
  const create = useMutation(api.catalog.create);
  const update = useMutation(api.catalog.update);
  const archiveOne = useMutation(api.catalog.archiveOne);
  const addComponent = useMutation(api.catalog.addComponent);
  const updateComponent = useMutation(api.catalog.updateComponent);
  const removeComponent = useMutation(api.catalog.removeComponent);
  const bulkArchive = useMutation(api.catalog.bulkArchive);
  const bulkRemove = useMutation(api.catalog.bulkRemove);
  const clear = useMutation(api.catalog.clear);

  return useMemo(
    () => ({
      createItem: (v: CatalogFormValues) =>
        create({ input: itemInput(v, false) }),
      updateItem: (id: ItemId, v: CatalogFormValues, composable: boolean) =>
        update({ id, input: itemInput(v, composable) }),
      archiveItem: (id: ItemId) => archiveOne({ id }),
      addComponent: (itemId: ItemId, v: CatalogComponentFormValues) =>
        addComponent({ itemId, input: componentInput(v) }),
      updateComponent: (
        itemId: ItemId,
        key: string,
        v: CatalogComponentFormValues,
      ) => updateComponent({ itemId, key, input: componentInput(v) }),
      removeComponent: (itemId: ItemId, key: string) =>
        removeComponent({ itemId, key }),
      bulkArchive: (ids: ItemId[]) => bulkArchive({ ids }),
      bulkRemove: (ids: ItemId[]) => bulkRemove({ ids }),
      clear: (mode: "archive" | "delete") => clear({ mode }),
    }),
    [
      create,
      update,
      archiveOne,
      addComponent,
      updateComponent,
      removeComponent,
      bulkArchive,
      bulkRemove,
      clear,
    ],
  );
}
