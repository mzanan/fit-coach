import { z } from "zod";

import {
  COACH_RULES_MAX,
  DINING_MODES,
  isChatLanguage,
  LOCATION_MAX,
  SUMMARY_RULES_MAX,
} from "@/lib/constants";
import { isValidTimezone } from "@/lib/dates";

export const coachRulesInput = z.object({
  rules: z.string().max(COACH_RULES_MAX),
});

export const summaryRulesInput = z.object({
  rules: z.string().max(SUMMARY_RULES_MAX),
});

export const chatLanguageInput = z.object({
  language: z
    .string()
    .refine((value) => !value.trim() || isChatLanguage(value.trim()), {
      message: "Use a language name, up to three words",
    }),
});

export const diningModeInput = z.object({
  mode: z.enum(DINING_MODES),
});

export const profileSettingsInput = z.object({
  sex: z.enum(["male", "female"]).nullable(),
  birth_year: z
    .number()
    .int()
    .min(1900)
    .refine(
      (year) => year <= new Date().getFullYear(),
      "Birth year cannot be in the future.",
    )
    .nullable(),
  height_cm: z.number().min(0).max(300).nullable(),
  timezone: z
    .string()
    .refine(
      isValidTimezone,
      "Use a valid IANA timezone name, like America/New_York.",
    )
    .nullable(),
  day_cutoff_hour: z.number().int().min(0).max(12),
});

export const currentLocationInput = z.object({
  location: z.string().trim().min(1).max(LOCATION_MAX).nullable(),
});

export interface ProfileFormValues {
  sex: string;
  birthYear: string;
  height: string;
  timezone: string;
  cutoff: string;
}

export function profileSettingsArgs(values: ProfileFormValues) {
  return {
    sex: values.sex === "female" || values.sex === "male" ? values.sex : null,
    birthYear: values.birthYear === "" ? null : Number(values.birthYear),
    heightCm: values.height === "" ? null : Number(values.height),
    timezone: values.timezone.trim() || null,
    dayCutoffHour: Number(values.cutoff),
  };
}
