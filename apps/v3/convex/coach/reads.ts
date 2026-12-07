import { v } from "convex/values";
import { coachQuery } from "../functions";
import { activeItems } from "../model/catalog";
import {
  coachPromptData,
  coachSnapshotLines,
  coachToday,
} from "../model/coachContext";
import { coachRead } from "../model/coachReads";
import { getProfile } from "../model/profiles";

export const run = coachQuery({
  args: { today: v.string(), tool: v.string(), input: v.any() },
  handler: async (ctx, { today, tool, input }) =>
    coachRead(ctx, ctx.user._id, today, tool, input ?? {}),
});

export type TurnContext = Awaited<ReturnType<typeof coachPromptData>>;

export const turnContext = coachQuery({
  args: {},
  handler: async (ctx): Promise<TurnContext> => {
    const today = coachToday(await getProfile(ctx, ctx.user._id));
    return await coachPromptData(ctx, ctx.user._id, today);
  },
});

export const snapshot = coachQuery({
  args: {},
  handler: async (ctx): Promise<string[]> => {
    const today = coachToday(await getProfile(ctx, ctx.user._id));
    return await coachSnapshotLines(ctx, ctx.user._id, today);
  },
});

export const catalogTerms = coachQuery({
  args: {},
  handler: async (ctx): Promise<string[]> =>
    (await activeItems(ctx.db, ctx.user._id)).flatMap((item) => [
      item.name,
      ...item.components.map((component) => component.name),
    ]),
});
