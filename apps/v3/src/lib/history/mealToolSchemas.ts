import { z } from "zod";

import { MAX_PORTIONS, MEAL_CATEGORIES } from "@/lib/constants";
import { alcoholGrams } from "@/lib/validation";

const categoryKeys = MEAL_CATEGORIES.map((category) => category.key) as [
  string,
  ...string[],
];

export const confirmedField = z
  .boolean()
  .optional()
  .describe(
    "true only when the app asked for confirmation on a previous call and the user confirmed",
  );

export const logMealInput = z.object({
  item_id: z
    .string()
    .min(1)
    .describe("id of the catalog item, from search_catalog"),
  item_name: z.string().min(1).describe("exact name of that same catalog item"),
  category: z.enum(categoryKeys),
  portions: z
    .number()
    .positive()
    .max(MAX_PORTIONS)
    .default(1)
    .describe("servings of that item, 1 unless the user says otherwise"),
  confirmed: confirmedField,
});

export type LogMealInput = z.infer<typeof logMealInput>;

export const logEstimatedMealInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe(
      "the food as the user named it, e.g. 'Jugo de naranja exprimido sin azúcar (vaso)'",
    ),
  category: z.enum(categoryKeys),
  protein_g: z.number().min(0).max(300),
  fat_g: z.number().min(0).max(300),
  carbs_g: z.number().min(0).max(600),
  alcohol_g: alcoholGrams.default(0),
  based_on_item_id: z
    .string()
    .min(1)
    .optional()
    .describe(
      "id of the catalog item this dish is a modified version of, from search_catalog",
    ),
  confirmed: confirmedField,
});

export type LogEstimatedMealInput = z.infer<typeof logEstimatedMealInput>;
