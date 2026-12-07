import { v } from "convex/values";
import { dayString } from "@/lib/validation";
import { userQuery } from "./functions";
import { parseInput } from "./model/validate";
import { planFor } from "./model/plans";

export const forDay = userQuery({
  args: { day: v.string() },
  handler: async (ctx, args) =>
    planFor(ctx, ctx.user._id, parseInput(dayString, args.day)),
});
