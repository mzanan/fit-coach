import type { WithoutSystemFields } from "convex/server";
import { v } from "convex/values";
import { isChatLanguage } from "@/lib/constants";
import { todayLogicalDay } from "@/lib/dates";
import {
  chatLanguageInput,
  coachRulesInput,
  currentLocationInput,
  diningModeInput,
  profileSettingsInput,
  summaryRulesInput,
} from "@/lib/profileInputs";
import { targetsSchema } from "@/lib/targets";
import type { Doc } from "./_generated/dataModel";
import { userMutation, userQuery, userWrite } from "./functions";
import { parseInput } from "./model/validate";
import { recordTargetsEdit, targetFieldsOf } from "./model/plans";
import {
  dayConfigOf,
  getProfile,
  requireProfile,
  targetsFromProfile,
} from "./model/profiles";
import { writeOnce } from "./model/receipts";
import type { UserMutationCtx } from "./model/writeContext";

type ProfilePatch = Partial<
  Omit<WithoutSystemFields<Doc<"profiles">>, "userId">
>;

async function patchProfile(ctx: UserMutationCtx, fields: ProfilePatch) {
  const profile = await requireProfile(ctx, ctx.user._id);
  await ctx.db.patch("profiles", profile._id, {
    ...fields,
    updatedAt: Date.now(),
  });
  return profile;
}

const targetsArg = v.object({
  protein_target: v.number(),
  fat_min: v.number(),
  fat_max: v.number(),
  fat_floor: v.number(),
  carbs_gym: v.number(),
  carbs_rest: v.number(),
  calories_target: v.number(),
  calories_rest: v.number(),
});

export const get = userQuery({
  args: {},
  handler: async (ctx) => getProfile(ctx, ctx.user._id),
});

export const view = userQuery({
  args: {},
  handler: async (ctx) => {
    const profile = await getProfile(ctx, ctx.user._id);
    return {
      profile,
      dayConfig: dayConfigOf(profile),
      targets: profile ? targetsFromProfile(profile) : null,
    };
  },
});

export const updateTargetsWrite = userWrite({
  args: { targets: targetsArg, idempotencyKey: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const targets = parseInput(targetsSchema, args.targets);
    return await writeOnce(
      ctx,
      {
        idempotencyKey: args.idempotencyKey,
        tool: "set_targets",
        input: targets,
      },
      async () => {
        const profile = await patchProfile(ctx, targetFieldsOf(targets));
        await recordTargetsEdit(
          ctx,
          todayLogicalDay(dayConfigOf(profile)),
          targets,
        );
        return targets;
      },
    );
  },
});

export const updateTargets = userMutation(updateTargetsWrite);

export const updateCoachRules = userMutation({
  args: { rules: v.string() },
  handler: async (ctx, args) => {
    const { rules } = parseInput(coachRulesInput, args);
    await patchProfile(ctx, { coachRules: rules.trim() || undefined });
  },
});

export const updateSummaryRules = userMutation({
  args: { rules: v.string() },
  handler: async (ctx, args) => {
    const { rules } = parseInput(summaryRulesInput, args);
    await patchProfile(ctx, { summaryRules: rules.trim() || undefined });
  },
});

export const updateChatLanguage = userMutation({
  args: { language: v.string() },
  handler: async (ctx, args) => {
    const { language } = parseInput(chatLanguageInput, args);
    await patchProfile(ctx, { chatLanguage: language.trim() || undefined });
  },
});

export const detectChatLanguage = userMutation({
  args: { language: v.string() },
  handler: async (ctx, args) => {
    const language = args.language.trim();
    if (!isChatLanguage(language)) return false;
    const profile = await requireProfile(ctx, ctx.user._id);
    if (profile.chatLanguage) return false;
    await ctx.db.patch("profiles", profile._id, {
      chatLanguage: language,
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const updateDiningMode = userMutation({
  args: { mode: v.string() },
  handler: async (ctx, args) => {
    const { mode } = parseInput(diningModeInput, args);
    await patchProfile(ctx, { diningMode: mode });
  },
});

export const updateSettings = userMutation({
  args: {
    sex: v.union(v.string(), v.null()),
    birthYear: v.union(v.number(), v.null()),
    heightCm: v.union(v.number(), v.null()),
    timezone: v.union(v.string(), v.null()),
    dayCutoffHour: v.number(),
  },
  handler: async (ctx, args) => {
    const settings = parseInput(profileSettingsInput, {
      sex: args.sex,
      birth_year: args.birthYear,
      height_cm: args.heightCm,
      timezone: args.timezone,
      day_cutoff_hour: args.dayCutoffHour,
    });
    await patchProfile(ctx, {
      sex: settings.sex ?? undefined,
      birthYear: settings.birth_year ?? undefined,
      heightCm: settings.height_cm ?? undefined,
      timezone: settings.timezone ?? undefined,
      dayCutoffHour: settings.day_cutoff_hour,
    });
  },
});

export const setCurrentLocationWrite = userWrite({
  args: {
    location: v.union(v.string(), v.null()),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { location } = parseInput(currentLocationInput, {
      location: args.location,
    });
    return await writeOnce(
      ctx,
      {
        idempotencyKey: args.idempotencyKey,
        tool: "set_current_location",
        input: { location },
      },
      async () => {
        await patchProfile(ctx, { currentLocation: location ?? undefined });
        return { currentLocation: location };
      },
    );
  },
});

export const setCurrentLocation = userMutation(setCurrentLocationWrite);
