import { v } from "convex/values";
import { userQuery } from "./functions";
import { dayData, dayDetail } from "./model/dayData";

export const get = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => await dayData(ctx, ctx.user._id, day),
});

export const detail = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => dayDetail(ctx, ctx.user._id, day),
});
