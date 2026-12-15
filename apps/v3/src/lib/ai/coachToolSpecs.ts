import { z } from "zod";

import {
  CARD_WRITE_TOOLS,
  COMPANY_OPTIONS,
  FATIGUE_SCORE_MAX,
  FATIGUE_SCORE_MIN,
  FATIGUE_TIMES_OF_DAY,
  LOCATION_MAX,
  MAX_PORTIONS,
  MEAL_CATEGORIES,
  MEASUREMENT_TYPES,
  type CompanyOptionKey,
  type MealCategoryKey,
} from "@/lib/constants";
import {
  deleteMealInput,
  getDayInput,
  updateMealInput,
} from "@/lib/history/schemas";
import { memoryCommandInput } from "@/lib/history/memorySchemas";
import { CADENCE_DEFS, TREATMENT_END_SUFFIX } from "@/lib/reminderSchedule";
import { targetsSchema } from "@/lib/targets";
import {
  alcoholGrams,
  calendarDay,
  measurementValue,
  workoutSessionInput,
} from "@/lib/validation";
import { PROGRESSION_SESSIONS_REQUIRED } from "@/lib/workoutHistory";

const CATEGORY_KEYS = MEAL_CATEGORIES.map((c) => c.key) as [
  MealCategoryKey,
  ...MealCategoryKey[],
];

const COMPANY_KEYS = COMPANY_OPTIONS.map((c) => c.key) as [
  CompanyOptionKey,
  ...CompanyOptionKey[],
];

const confirmedField = z
  .boolean()
  .optional()
  .describe(
    "true only when the app asked for confirmation on a previous call and the user confirmed",
  );

const TIME_OF_DAY_KEYS = FATIGUE_TIMES_OF_DAY.map((t) => t.key) as [
  string,
  ...string[],
];

const fatigueScoreSchema = z
  .number()
  .int()
  .min(FATIGUE_SCORE_MIN)
  .max(FATIGUE_SCORE_MAX)
  .nullable()
  .default(null);

const fatigueSleepHoursSchema = z
  .number()
  .min(0)
  .max(24)
  .nullable()
  .default(null);

const fatigueSleepLocationSchema = z
  .string()
  .trim()
  .max(100)
  .nullable()
  .default(null)
  .transform((value) => (value && value.length > 0 ? value : null));

const MEASUREMENT_TYPE_KEYS = MEASUREMENT_TYPES.map((t) => t.key) as [
  string,
  ...string[],
];

const measurementTypeSchema = z.enum(MEASUREMENT_TYPE_KEYS);

const measurementValueSchema = measurementValue.nullable().default(null);

const writeDayField = calendarDay
  .nullish()
  .describe(
    "day this entry belongs to, YYYY-MM-DD; omit for today. Pass an earlier day when the user reports something from a past day (e.g. yesterday's steps). Never a future day.",
  );

const closeDayInput = z.object({
  steps: z.number().int().min(0).max(100000),
  notes: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .describe(
      "closing note; omit it to keep the day's existing notes, pass an empty string to clear them",
    ),
  day: writeDayField,
});

const MEMORY_TOOL_DESCRIPTION =
  'Your persistent memory about the user, kept as files under /memories. Commands: view (a file with line numbers, optional view_range [first, last]; a folder lists its files), create (a new file with file_text; fails when the file exists), str_replace (old_str must appear exactly once; it becomes new_str), insert (insert_text after line insert_line, 0 is the top, above the title), delete (a file or a folder), rename (old_path to new_path; never overwrites). Layout: one file per topic (diet, restaurants, training, measurements, health, lifestyle, context), e.g. /memories/diet.md; folders under /memories are cities only, for facts that hold in one city, e.g. /memories/lisbon/restaurants.md. Files are written in English (proper names unchanged). A file starts with a title line "# Topic" and holds one entry per line, "- YYYY-MM-DD: text"; a key entry (hard constraint or fixed rule) is "- YYYY-MM-DD !: text" and the index shows it every turn. /memories/MEMORY.md is the index the app builds; it is read-only.';

const MEMORY_READ_ONLY_DESCRIPTION =
  "Read your persistent memory about the user, kept as files under /memories. Only command view works with this model: a file with line numbers (optional view_range [first, last]) or a folder listing.";

const logWorkoutSessionInput = workoutSessionInput.extend({
  day: writeDayField,
});

const setTargetsInput = targetsSchema;

export const logMealInput = z.object({
  item_id: z.string().min(1),
  item_name: z.string().min(1),
  category: z.enum(CATEGORY_KEYS),
  portions: z.number().positive().max(MAX_PORTIONS).default(1),
});

export { closeDayInput, setTargetsInput };

export interface CoachToolSpec {
  description: string;
  inputSchema: z.ZodType;
}

export const COACH_READ_TOOLS = [
  "get_current_time",
  "get_today",
  "get_day",
  "get_day_status",
  "suggest_meals",
  "search_catalog",
  "get_workouts",
  "get_body_scans",
  "check_progression_eligible",
  "get_todays_routine",
  "get_progress_overview",
  "memory",
  "get_upcoming_reminders",
] as const;

export type CoachReadTool = (typeof COACH_READ_TOOLS)[number];

export const MEMORY_TOOL = "memory" satisfies CoachReadTool;

export const COACH_WRITE_TOOLS = [
  "log_meal",
  "log_estimated_meal",
  "update_meal",
  "delete_meal",
  "update_rule",
  "set_current_location",
  "log_fatigue",
  "log_workout_session",
  "log_measurement",
  "close_day",
  "set_targets",
] as const;

export type CoachWriteTool = (typeof COACH_WRITE_TOOLS)[number];

const CARD_TOOLS: ReadonlySet<string> = new Set(CARD_WRITE_TOOLS);

export function needsCardApproval(name: string): boolean {
  return CARD_TOOLS.has(name);
}

export function isCoachWriteTool(name: string): name is CoachWriteTool {
  return (COACH_WRITE_TOOLS as readonly string[]).includes(name);
}

export type CoachToolName = CoachReadTool | CoachWriteTool;

export type SuggestMealsInput = {
  category: MealCategoryKey;
  company?: CompanyOptionKey;
  delivery_only?: boolean;
};

export function coachToolSpecs(
  allowWrite: boolean,
): Record<CoachToolName, CoachToolSpec> {
  return {
    get_current_time: {
      description:
        "Get the current date and time in the user's own timezone, plus the logical day the app is currently logging to. Call this whenever the answer depends on what time it is. Never state or guess the time without calling this first. Use `date` when the user asks what day or time it is, and `logical_day` when the answer is about what the app is logging to: between midnight and the user's day cutoff hour those two are deliberately different days, and saying so is the correct answer, not a contradiction.",
      inputSchema: z.object({}),
    },
    get_today: {
      description:
        "Get today's logged meals, running macro totals, what macros remain for the day, and the user's daily targets, plus whether today is a gym day.",
      inputSchema: z.object({}),
    },
    get_day: {
      description:
        "Read any past or present day: its day type, steps, notes and whether it is closed, every meal with its id, macro totals with kcal (alcohol included), the targets of the plan that applied that day, and the gym session with notes and PR flags. Read a day before correcting it.",
      inputSchema: getDayInput,
    },
    get_day_status: {
      description:
        "Get today's close-day status: whether the day has been closed, steps logged, notes, which macros are outside their target band, and the rolling average of logged steps since Monday this week. Read-only, no confirmation needed.",
      inputSchema: z.object({}),
    },
    suggest_meals: {
      description:
        "Suggest catalog items that fit today's remaining macros for a given meal category, filtered by the user's rotation rules (closed weekdays, dinner-only items, who they are eating with, delivery-only). Read-only, no confirmation needed. Returns at most 12 items sorted by protein descending, each with its macros and what would remain after eating it.",
      inputSchema: z.object({
        category: z.enum(CATEGORY_KEYS),
        company: z
          .enum(COMPANY_KEYS)
          .optional()
          .describe("solo or partner, omit if unknown"),
        delivery_only: z.boolean().optional(),
      }),
    },
    search_catalog: {
      description:
        "Search the user's saved food catalog by name or place. Each result carries the `id` you must pass to log_meal together with its exact `name`. Pass every term worth trying in one call: they are searched together. The catalog is stored in the words the user typed, often English even when they ask in another language, so include the English translation of each term alongside the original. When nothing matches the terms in a catalog that has items, it returns a sample spread across the user's places, so a miss is not an empty catalog; an empty catalog says so in the note. Read the `note` field: it tells you what the result actually is. Each item's `match` is `alias` (a nickname the user confirmed for it), `strong` (every word of a term is in its name), `partial` (only some words are) or `sample` (not matched, a catalog sample); `best_match` is the best label found, `none` when nothing matched. A macro of null means that number was never recorded: say so instead of guessing it.",
      inputSchema: z.object({
        queries: z.array(z.string().trim().min(1)).min(1),
      }),
    },
    get_workouts: {
      description:
        "Get the user's most recent workouts. Returns up to `limit` sessions, the newest ones with exercises and sets.",
      inputSchema: z.object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(10)
          .describe("How many recent sessions"),
      }),
    },
    get_body_scans: {
      description:
        "Get the user's latest InBody body scans (weight, skeletal muscle, body fat, visceral fat).",
      inputSchema: z.object({}),
    },
    check_progression_eligible: {
      description: `Check whether the user's last ${PROGRESSION_SESSIONS_REQUIRED} sessions of a given exercise were both "clean" (reps held steady or increased across every set, no set finishing weaker than it started). This is the signal to raise the weight next time. Pass the exact exercise name, e.g. from get_workouts. Read-only, no confirmation needed.`,
      inputSchema: z.object({
        exercise_name: z
          .string()
          .trim()
          .min(1)
          .describe("exact exercise name, e.g. from get_workouts"),
      }),
    },
    get_todays_routine: {
      description:
        "Today's prescribed routine from the user's saved split: exercises, target sets x reps, prescribed weight and whether it was raised after 2 clean sessions. Read-only.",
      inputSchema: z.object({}),
    },
    get_progress_overview: {
      description:
        "Get the user's full progress arc since they started using the app: every InBody scan on record, not just the latest, the day they first logged a meal or workout, how many distinct days they have logged meals since, and their average fatigue/energy score over the last two weeks. Use this for a weekly or overall progress summary, comparing against where the user started, never for a single day's question.",
      inputSchema: z.object({}),
    },
    memory: {
      description: allowWrite
        ? MEMORY_TOOL_DESCRIPTION
        : MEMORY_READ_ONLY_DESCRIPTION,
      inputSchema: memoryCommandInput,
    },
    get_upcoming_reminders: {
      description:
        "Get overdue/upcoming reminders you should raise proactively: progress photo (default every 4 weeks), waist measurement (default every 2 weeks), the next InBody scan if the user set a cadence for it, and any standing rule stored as a `..._end_date` (e.g. a treatment or medication end date). Read-only, no confirmation needed. Reminders already due are also included automatically in your context every turn, so you rarely need to call this yourself; use it if you want to double-check before mentioning one.",
      inputSchema: z.object({}),
    },
    log_meal: {
      description:
        "Log a meal the user has eaten, using an item from their catalog. Only call this when the user asks for it, or reports the meal in the same message as other things to log (that message is the request). Pass the `id` and the exact `name` of a catalog item a previous search returned: the app resolves the macros itself from that item, so never pass macro numbers. Use `portions` when they ate more or less than one serving. This writes immediately, with no confirmation step: call it only for a meal the user asked to log or reported together with other logs. When several catalog items differ only in size, use any of them and scale `portions` to the amount the user ate.",
      inputSchema: z.object({
        item_id: z
          .string()
          .min(1)
          .describe("id of the catalog item, from search_catalog"),
        item_name: z
          .string()
          .min(1)
          .describe("exact name of that same catalog item"),
        category: z.enum(CATEGORY_KEYS),
        portions: z
          .number()
          .positive()
          .max(MAX_PORTIONS)
          .default(1)
          .describe("servings of that item, 1 unless the user says otherwise"),
        confirmed: confirmedField,
        day: writeDayField,
      }),
    },
    log_estimated_meal: {
      description:
        "Log a meal the user ate that is NOT in their catalog, with macros you estimate for the amount they said they ate. Use this whenever the user asks to log something and search_catalog returned no matching item: never ask whether to log it or whether to add it to the catalog, estimate and call this. Pass the food name as the user said it and integer grams of protein, fat and carbs for the portion eaten, plus grams of alcohol (ethanol) for alcoholic drinks. When the user ate a catalog dish with a change they described (with X instead of Y, without X, extra X), this is also the tool: never ask which item they meant, start from that item's macros, adjust them for the change and pass its id as based_on_item_id. The app marks the entry as an estimate. This writes immediately, with no confirmation step.",
      inputSchema: z.object({
        name: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .describe(
            "the food as the user named it, e.g. 'Jugo de naranja exprimido sin azúcar (vaso)'",
          ),
        category: z.enum(CATEGORY_KEYS),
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
        day: writeDayField,
      }),
    },
    update_meal: {
      description:
        "Correct one meal the user already logged, on any day. Read the day first with get_today or get_day and pass that meal's id, its day and its current name. Change only what the user corrected: the name, the category, the amount with scale (0.5 for half, 2 for double, it multiplies every macro), or exact macro numbers. When the user says the logged food was the wrong one and the right one is in the catalog, search it and switch the meal to it with catalog_item_id and item_name: never rewrite the name and macros by hand for a food the catalog has. Only call this when the user says a logged meal is wrong; never log a new meal to correct an old one. This writes immediately, with no confirmation step.",
      inputSchema: updateMealInput,
    },
    delete_meal: {
      description:
        "Delete one meal the user logged by mistake, on any day. Read the day first with get_today or get_day and pass that meal's id, its day and its current name. Only call this when the user asks to remove that meal; to change its amount or macros use update_meal instead. This writes immediately, with no confirmation step.",
      inputSchema: deleteMealInput,
    },
    update_rule: {
      description:
        "Set or change a standing rule for this user: a fixed operational fact the coach must always follow until it is changed again, e.g. medication timing, a dietary restriction, routine split, or a reminder cadence. Use a short snake_case `key` naming the rule and the exact `value`. Setting an existing key replaces its value; the previous value stops applying. Only call this when the user asks to set or change a rule, never for a one-off preference (that belongs in memory, not here). This writes immediately, with no confirmation step." +
        ` Reserved keys read by the reminder system, use these EXACT keys and formats or the reminder never fires: ${CADENCE_DEFS.map((d) => `\`${d.ruleKey}\``).join(", ")} take an integer number of days as the value, e.g. key "${CADENCE_DEFS[2].ruleKey}" value "21" for "recordame el InBody cada 21 días". Any key ending in "${TREATMENT_END_SUFFIX}" (e.g. "creatine${TREATMENT_END_SUFFIX}") takes a value in exactly YYYY-MM-DD format, e.g. key "creatine${TREATMENT_END_SUFFIX}" value "2026-08-30" for "estoy tomando creatina hasta el 30 de agosto". Never invent a differently-named or differently-formatted key for these two cases.`,
      inputSchema: z.object({
        key: z
          .string()
          .trim()
          .min(1)
          .describe(
            `short snake_case name for the rule, e.g. medication_timing. For reminder cadences and treatment end dates use the reserved keys and formats from the tool description (${CADENCE_DEFS.map((d) => d.ruleKey).join(", ")}, or any key ending in ${TREATMENT_END_SUFFIX})`,
          ),
        value: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe(
            "the exact rule value to store. For reminder cadence keys, an integer number of days. For *_end_date keys, exactly YYYY-MM-DD",
          ),
      }),
    },
    set_current_location: {
      description:
        "Set the city the user lives in now, when they say they moved or are staying somewhere else, e.g. Hoi An. When it is the same place as one of the cities that already have a memory folder (listed in your instructions), pass that exact name. Memory folders of another city stay saved and come back when the user returns there. Pass null when the user has no fixed city.",
      inputSchema: z.object({
        city: z.string().trim().min(1).max(LOCATION_MAX).nullable(),
      }),
    },
    log_fatigue: {
      description:
        "Log the user's fatigue/energy score (1-5) and/or sleep info for a moment of the day: morning or post_lunch. All three fields (score, sleep_hours, sleep_location) are optional and independent: pass a field only when the user mentioned it in THIS message, leave it null otherwise, and logging the same time_of_day again on the same day only overwrites the fields you pass, it never blanks out a field the user already logged earlier with a null from a later call that didn't mention it. If the user only mentions sleep (e.g. 'dormí 6 horas') without saying how they felt, call this with score null to save the sleep data, but you MUST still ask them for the energy score in your reply so it can be logged in a follow-up turn. This writes immediately, with no confirmation step.",
      inputSchema: z.object({
        time_of_day: z.enum(TIME_OF_DAY_KEYS).describe("morning or post_lunch"),
        score: fatigueScoreSchema.describe(
          "fatigue/energy score, 1 (exhausted) to 5 (fresh); null if the user didn't say",
        ),
        sleep_hours: fatigueSleepHoursSchema.describe(
          "hours slept, only if the user mentioned it (0 is valid for an all-nighter)",
        ),
        sleep_location: fatigueSleepLocationSchema.describe(
          "where they slept, only if it wasn't their usual bed",
        ),
        day: writeDayField,
      }),
    },
    log_workout_session: {
      description:
        'Log a completed gym session: which exercises, and for each one its sets with reps and weight (per_side true when the weight is per dumbbell/side rather than total). The sets array needs ONE ENTRY PER SET actually performed: "3x8 at 60kg" is three separate set objects, each {reps: 8, weight: 60}, never one entry meant to summarize all three. Only call this when the user reports what they actually did in the gym. session_type is a short label like "Upper A". Pass exercise_catalog_id only when you have a real id (e.g. from get_workouts or a catalog search); omit it entirely otherwise, never pass null, and the app will try to match the exercise by name itself. weight can be null for bodyweight sets. This writes immediately, with no confirmation step.',
      inputSchema: logWorkoutSessionInput,
    },
    log_measurement: {
      description:
        "Log a body measurement: waist (cm) or weight (kg) with its value, or a progress photo (no value, just marks that one was taken that day). Only call this when the user reports a measurement or confirms they took a progress photo. Never invent a value. This writes immediately, with no confirmation step.",
      inputSchema: z.object({
        type: measurementTypeSchema.describe("waist, weight, or photo"),
        value: measurementValueSchema.describe(
          "the measured value, cm for waist or kg for weight; omit or pass null for photo",
        ),
        confirmed: confirmedField,
        day: writeDayField,
      }),
    },
    close_day: {
      description:
        "Close a day: record its final steps and optional notes, today unless `day` names an earlier day. Only call this when the user reports their step count for a day or explicitly asks to close it. The tool result includes that day's macro summary against target, which macros are outside their band, and the weekly steps average, so use it to answer follow-up questions instead of calling get_day_status right after. The user confirms before anything is written.",
      inputSchema: closeDayInput,
    },
    set_targets: {
      description:
        "Set the user's daily macro targets: protein (g), fat floor/min/max (g), carbs on gym and rest days (g), calories on gym and rest days. Call this when the user states their targets or agrees to the numbers you proposed after discussing their goal, body scan and activity. Always pass all 8 values. The user confirms before anything is written. Never call it to adjust targets on your own initiative.",
      inputSchema: setTargetsInput,
    },
  };
}
