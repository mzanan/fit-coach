export interface ResolvedMeal {
  catalog_item_id: string;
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
  | "bad_portions"
  | "not_found"
  | "name_mismatch"
  | "no_macros";
