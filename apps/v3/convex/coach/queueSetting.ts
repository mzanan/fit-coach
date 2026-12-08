import { ConvexError, v } from "convex/values";
import { internalSystemMutation } from "../functions";
import { replyQueueSetting } from "../schema";

export const setForEmail = internalSystemMutation({
  args: { email: v.string(), queue: replyQueueSetting },
  handler: async (ctx, { email, queue }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new ConvexError("No user with that email");
    await ctx.db.patch("users", user._id, { coachQueue: queue });
  },
});
