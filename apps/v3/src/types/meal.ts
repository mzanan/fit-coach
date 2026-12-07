export interface MealRecord {
  id: string;
  user_id: string;
  logical_day: string;
  category: string;
  name: string;
  place: string | null;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
  fat_quality: string | null;
  catalog_item_id: string | null;
  created_at: Date;
}
