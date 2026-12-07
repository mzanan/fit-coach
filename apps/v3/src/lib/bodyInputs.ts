import { z } from "zod";

import {
  FATIGUE_SCORE_MAX,
  FATIGUE_SCORE_MIN,
  FATIGUE_TIMES_OF_DAY,
  MEASUREMENT_TYPES,
} from "@/lib/constants";
import { measurementValue } from "@/lib/validation";

export const PROGRESS_SCAN_LIMIT = 24;
export const PROGRESS_FATIGUE_WINDOW_DAYS = 14;
export const SCAN_HISTORY_LIMIT = 24;
export const ADHERENCE_MAX_DAYS = 120;
export const DAILY_INTAKE_DAYS = 14;
export const RECENT_SCANS_MAX = 50;
export const MEASUREMENTS_LIST_MAX = 365;

const TIME_OF_DAY_KEYS = FATIGUE_TIMES_OF_DAY.map((t) => t.key) as [
  string,
  ...string[],
];

const MEASUREMENT_TYPE_KEYS = MEASUREMENT_TYPES.map((t) => t.key) as [
  string,
  ...string[],
];

export const timeOfDaySchema = z.enum(TIME_OF_DAY_KEYS);

export const fatigueScoreSchema = z
  .number()
  .int()
  .min(FATIGUE_SCORE_MIN)
  .max(FATIGUE_SCORE_MAX)
  .nullable()
  .default(null);

export const fatigueSleepHoursSchema = z
  .number()
  .min(0)
  .max(24)
  .nullable()
  .default(null);

export const fatigueSleepLocationSchema = z
  .string()
  .trim()
  .max(100)
  .nullable()
  .default(null)
  .transform((value) => (value && value.length > 0 ? value : null));

export const fatigueLogInput = z.object({
  time_of_day: timeOfDaySchema,
  score: fatigueScoreSchema,
  sleep_hours: fatigueSleepHoursSchema,
  sleep_location: fatigueSleepLocationSchema,
});

export const measurementTypeSchema = z.enum(MEASUREMENT_TYPE_KEYS);

export const measurementInput = z
  .object({
    type: measurementTypeSchema,
    value: measurementValue.nullable().default(null),
  })
  .transform((input) => ({
    type: input.type,
    value: input.type === "photo" ? null : input.value,
  }));

export const measurementsFormInput = z
  .object({
    waist: measurementValue.nullish(),
    weight: measurementValue.nullish(),
  })
  .refine((data) => data.waist != null || data.weight != null, {
    message: "Enter at least one measurement",
  });

const measure = z.number().min(0).max(10000).nullable();
const control = z.number().min(-500).max(500).nullable();

export const scanInput = z.object({
  taken_at: z.string().min(1),
  device: z.string().max(80).nullable(),
  location: z.string().max(120).nullable(),
  member_id: z.string().max(80).nullable(),
  gender: z.string().max(20).nullable(),
  body_balance_upper: z.string().max(40).nullable(),
  body_balance_lower: z.string().max(40).nullable(),
  body_balance_upper_lower: z.string().max(40).nullable(),
  height_cm: measure,
  age: measure,
  weight_kg: measure,
  skeletal_muscle_kg: measure,
  body_fat_kg: measure,
  body_fat_pct: measure,
  bmi: measure,
  visceral_fat_level: measure,
  total_body_water_l: measure,
  bmr_kcal: measure,
  inbody_score: measure,
  protein_kg: measure,
  minerals_kg: measure,
  bone_mineral_kg: measure,
  soft_lean_mass_kg: measure,
  fat_free_mass_kg: measure,
  body_cell_mass_kg: measure,
  ecw_ratio: measure,
  phase_angle: measure,
  smi: measure,
  visceral_fat_area_cm2: measure,
  waist_circumference_cm: measure,
  waist_hip_ratio: measure,
  obesity_degree_pct: measure,
  recommended_kcal: measure,
  target_weight_kg: measure,
  weight_control_kg: control,
  fat_control_kg: control,
  muscle_control_kg: control,
  segmental: z.string().nullable(),
  notes: z.string().max(500).nullable(),
});

export type ScanInput = z.infer<typeof scanInput>;

export const importedScanInput = z.object({
  taken_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weight_kg: z.number().nullable(),
  skeletal_muscle_kg: z.number().nullable(),
  body_fat_kg: z.number().nullable(),
  body_fat_pct: z.number().nullable(),
  bmi: z.number().nullable(),
  visceral_fat_level: z.number().nullable(),
  bmr_kcal: z.number().nullable(),
  inbody_score: z.number().nullable(),
  waist_circumference_cm: z.number().nullable(),
  height_cm: z.number().nullable(),
});

export type ImportedScanInput = z.infer<typeof importedScanInput>;

export function scanDateMs(value: string): number {
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) throw new Error("Invalid scan date");
  return ms;
}

export function noonOfDayMs(day: string): number {
  return scanDateMs(`${day}T12:00:00`);
}
