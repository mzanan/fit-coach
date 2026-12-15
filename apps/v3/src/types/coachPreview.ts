import type {
  CLOSE_DAY_TOOL,
  FATIGUE_TOOL,
  MEASUREMENT_TOOL,
  RULE_TOOL,
  SET_TARGETS_TOOL,
  WORKOUT_TOOL,
  WRITE_TOOL,
} from "@/lib/constants";

export interface SizeVariant {
  id: string;
  name: string;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  alcohol_g: number;
  kcal: number;
}

export interface LogMealPreview {
  toolName: typeof WRITE_TOOL;
  category: string;
  name: string;
  place: string | null;
  portions: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  kcal: number;
  day: string;
  itemId: string;
  variants: SizeVariant[];
  toolCallId: string;
}

export interface UpdateRulePreview {
  toolName: typeof RULE_TOOL;
  key: string;
  oldValue: string | null;
  newValue: string;
  toolCallId: string;
}

export interface LogFatiguePreview {
  toolName: typeof FATIGUE_TOOL;
  day: string;
  timeOfDay: string;
  score: number | null;
  sleepHours: number | null;
  sleepLocation: string | null;
  previousScore: number | null;
  toolCallId: string;
}

export interface LogWorkoutSessionPreview {
  toolName: typeof WORKOUT_TOOL;
  day: string;
  label: string;
  exercises: {
    name: string;
    sets: { reps: number | null; weight: number | null; per_side: boolean }[];
  }[];
  toolCallId: string;
}

export interface LogMeasurementPreview {
  toolName: typeof MEASUREMENT_TOOL;
  day: string;
  type: string;
  value: number | null;
  previousValue: number | null;
  toolCallId: string;
}

export interface CloseDayPreview {
  toolName: typeof CLOSE_DAY_TOOL;
  day: string;
  dayLabel: string;
  steps: number;
  notes: string | null;
  previousSteps: number | null;
  toolCallId: string;
}

export interface SetTargetsPreview {
  toolName: typeof SET_TARGETS_TOOL;
  protein_target: number;
  fat_floor: number;
  fat_min: number;
  fat_max: number;
  carbs_gym: number;
  carbs_rest: number;
  calories_target: number;
  calories_rest: number;
  toolCallId: string;
}

export type PendingPreview =
  | LogMealPreview
  | UpdateRulePreview
  | LogFatiguePreview
  | LogWorkoutSessionPreview
  | LogMeasurementPreview
  | CloseDayPreview
  | SetTargetsPreview;
