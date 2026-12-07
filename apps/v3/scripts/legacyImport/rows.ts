export interface LegacyUserRow {
  id: string;
  email: string;
}

export interface ProfileRow {
  user_id: string;
  sex: string;
  birth_year: number | null;
  height_cm: number | null;
  timezone: string;
  day_cutoff_hour: number;
  protein_target: number | null;
  fat_min: number | null;
  fat_max: number | null;
  fat_floor: number | null;
  carbs_gym: number | null;
  carbs_rest: number | null;
  calories_target: number | null;
  calories_rest: number | null;
  seeded_at: Date | null;
  ai_provider: string | null;
  coach_rules: string | null;
  summary_rules: string | null;
  dining_mode: string | null;
  chat_language: string | null;
  current_location: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CatalogItemRow {
  id: string;
  user_id: string;
  name: string;
  place: string | null;
  protein_g: number | null;
  fat_g: number | null;
  carbs_g: number | null;
  alcohol_g: number;
  fat_quality: string | null;
  notes: string | null;
  is_composable: boolean;
  archived: boolean;
  delivery: boolean;
  dinner_only: boolean;
  company: string | null;
  closed_weekdays: string | null;
  auto_day_type: string | null;
  auto_category: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CatalogComponentRow {
  id: string;
  item_id: string;
  user_id: string;
  name: string;
  group_name: string;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
  fat_quality: string | null;
  sort: number;
}

export interface CatalogAliasRow {
  id: string;
  user_id: string;
  item_id: string;
  alias_norm: string;
  source: string;
  created_at: Date;
}

export interface RoutineSlotRow {
  id: string;
  user_id: string;
  weekday: number;
  label: string;
}

export interface RoutineExerciseRow {
  id: string;
  user_id: string;
  label: string;
  name: string;
  exercise_catalog_id: string | null;
  sort: number;
  target_sets: number;
  target_reps: number;
  current_weight: number | null;
  per_side: boolean;
  increment_kg: number;
  reps_max: number | null;
  target_seconds: number | null;
  rest_seconds: number | null;
  target_rir: number | null;
  notes: string | null;
  active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface RoutineVersionRow {
  id: string;
  user_id: string;
  effective_from: string | null;
  ended_on: string | null;
  name: string;
  reason: string | null;
  review_on: string | null;
  routine: unknown;
  final_routine: unknown;
  created_at: Date;
}

export interface PlanRow {
  id: string;
  user_id: string;
  effective_from: string;
  phase: string;
  kcal_delta: number | null;
  protein_target: number;
  fat_min: number;
  fat_max: number;
  fat_floor: number;
  carbs_gym: number;
  carbs_rest: number;
  calories_target: number;
  calories_rest: number;
  decision: string;
  reason: string;
  review_on: string | null;
  created_at: Date;
}

export interface DayRow {
  id: string;
  user_id: string;
  logical_day: string;
  day_type: string;
  steps: number | null;
  notes: string | null;
  closed_at: Date | null;
  created_at: Date;
}

export interface MealRow {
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

export interface WorkoutRow {
  id: string;
  user_id: string;
  logical_day: string;
  label: string | null;
  notes: string | null;
  created_at: Date;
}

export interface WorkoutExerciseRow {
  id: string;
  workout_id: string;
  user_id: string;
  name: string;
  sort: number;
  notes: string | null;
  exercise_catalog_id: string | null;
}

export interface WorkoutSetRow {
  id: string;
  exercise_id: string;
  user_id: string;
  set_index: number;
  reps: number | null;
  weight: number | null;
  per_side: boolean;
  is_pr: boolean;
}

export interface BodyScanRow {
  id: string;
  user_id: string;
  taken_at: Date;
  weight_kg: number | null;
  skeletal_muscle_kg: number | null;
  body_fat_kg: number | null;
  body_fat_pct: number | null;
  bmi: number | null;
  visceral_fat_level: number | null;
  total_body_water_l: number | null;
  bmr_kcal: number | null;
  inbody_score: number | null;
  device: string | null;
  location: string | null;
  member_id: string | null;
  height_cm: number | null;
  age: number | null;
  gender: string | null;
  body_balance_upper: string | null;
  body_balance_lower: string | null;
  body_balance_upper_lower: string | null;
  protein_kg: number | null;
  minerals_kg: number | null;
  bone_mineral_kg: number | null;
  soft_lean_mass_kg: number | null;
  fat_free_mass_kg: number | null;
  body_cell_mass_kg: number | null;
  ecw_ratio: number | null;
  phase_angle: number | null;
  smi: number | null;
  visceral_fat_area_cm2: number | null;
  waist_circumference_cm: number | null;
  waist_hip_ratio: number | null;
  obesity_degree_pct: number | null;
  recommended_kcal: number | null;
  target_weight_kg: number | null;
  weight_control_kg: number | null;
  fat_control_kg: number | null;
  muscle_control_kg: number | null;
  segmental: string | null;
  notes: string | null;
  created_at: Date;
}

export interface BodyMeasurementRow {
  id: string;
  user_id: string;
  type: string;
  value: number | null;
  logical_day: string;
  created_at: Date;
}

export interface FatigueLogRow {
  id: string;
  user_id: string;
  logical_day: string;
  time_of_day: string;
  score: number | null;
  sleep_hours: number | null;
  sleep_location: string | null;
  created_at: Date;
}

export interface UserRuleRow {
  id: string;
  user_id: string;
  key: string;
  value: string;
  set_at: Date;
  active: boolean;
}

export interface HealthEventRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  details: string | null;
  started_on: string;
  resolved_on: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PendingItemRow {
  id: string;
  user_id: string;
  kind: string;
  text: string;
  due_on: string | null;
  done_on: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface MemoryFileRow {
  id: string;
  user_id: string;
  path: string;
  content: string;
  created_at: Date;
  updated_at: Date;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: Date;
}

export interface AiEventRow {
  id: string;
  user_id: string;
  provider: string | null;
  model: string | null;
  kind: string;
  detail: string | null;
  created_at: Date;
}

export interface ImportFileRow {
  id: string;
  user_id: string;
  name: string;
  status: string;
  chunk_index: number;
  chunk_total: number;
  error: string | null;
  text_hash: string | null;
  result: string | null;
  created_at: Date;
  started_at: Date;
  updated_at: Date;
}

export interface WriteChangeRow {
  id: string;
  user_id: string;
  source: string;
  table_name: string;
  op: string;
  row_id: string | null;
  before: unknown;
  after: unknown;
  created_at: Date;
}

export interface CoachMessageRow {
  id: string;
  user_id: string;
  role: string;
  content: string;
  generated: boolean;
  status: string;
  tool_parts: string | null;
  created_at: Date;
}
