"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useMemo } from "react";

import type { ActionFailure } from "@/lib/actionResult";
import { fatQualityOf } from "@/lib/mealFields";

export interface MealAdded {
  id: Id<"meals">;
}

export interface MealInput {
  name: string;
  place?: string;
  category: string;
  fat_quality: string;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
}

export function useMealMutations() {
  const addFromCatalog = useMutation(api.meals.addFromCatalog);
  const addComposable = useMutation(api.meals.addComposable);
  const addManual = useMutation(api.meals.addManual);
  const update = useMutation(api.meals.update);
  const repeat = useMutation(api.meals.repeat);
  const remove = useMutation(api.meals.remove);

  return useMemo(() => ({
    addFromCatalog: async (args: {
      itemId: string;
      category: string;
      day: string;
    }): Promise<MealAdded | ActionFailure> => {
      const result = await addFromCatalog(args);
      return result.ok ? { id: result.id } : result;
    },
    repeat: async (args: {
      mealId: Id<"meals">;
      category: string;
      day: string;
    }): Promise<MealAdded> => await repeat(args),
    addComposable: async (args: {
      itemId: Id<"catalogItems">;
      componentKeys: string[];
      category: string;
      day: string;
    }): Promise<MealAdded | ActionFailure> => {
      const result = await addComposable(args);
      return result.ok ? { id: result.id } : result;
    },
    addManual: async (
      input: MealInput & { place?: string },
      day: string,
    ): Promise<MealAdded | ActionFailure> => {
      const result = await addManual({
        name: input.name,
        place: input.place,
        category: input.category,
        day,
        fatQuality: fatQualityOf(input.fat_quality),
        proteinG: input.protein_g,
        fatG: input.fat_g,
        carbsG: input.carbs_g,
      });
      return result.ok ? { id: result.id } : result;
    },
    update: async (id: Id<"meals">, input: MealInput): Promise<null> => {
      await update({
        id,
        name: input.name,
        category: input.category,
        fatQuality: fatQualityOf(input.fat_quality),
        proteinG: input.protein_g,
        fatG: input.fat_g,
        carbsG: input.carbs_g,
      });
      return null;
    },
    remove: async (id: Id<"meals">): Promise<null> => {
      await remove({ id });
      return null;
    },
  }), [addFromCatalog, addComposable, addManual, update, repeat, remove]);
}
