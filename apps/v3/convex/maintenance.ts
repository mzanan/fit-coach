import { v } from "convex/values";
import { internal } from "./_generated/api";
import { cronMutation, internalSystemMutation } from "./functions";
import { pruneAiEvents } from "./model/aiEvents";
import { MAINTENANCE_USER_PAGE, pruneWriteHistory } from "./model/maintenance";
import { applyDuePlans } from "./model/plans";

export const runAll = internalSystemMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query("users")
      .paginate({ cursor: cursor ?? null, numItems: MAINTENANCE_USER_PAGE });
    for (const user of page.page) {
      await ctx.scheduler.runAfter(0, internal.maintenance.maintainUser, {
        userId: user._id,
      });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.maintenance.runAll, {
        cursor: page.continueCursor,
      });
    }
    return { users: page.page.length, done: page.isDone };
  },
});

export const maintainUser = cronMutation({
  args: {},
  handler: async (ctx) => {
    const events = await pruneAiEvents(ctx, ctx.user._id);
    const plan = await applyDuePlans(ctx);
    const history = await pruneWriteHistory(ctx, ctx.user._id);
    if (history.more) {
      await ctx.scheduler.runAfter(0, internal.maintenance.pruneHistory, {
        userId: ctx.user._id,
      });
    }
    return { events: events.deleted, plan, history: history.deleted };
  },
});

export const pruneHistory = internalSystemMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const history = await pruneWriteHistory(ctx, userId);
    if (history.more) {
      await ctx.scheduler.runAfter(0, internal.maintenance.pruneHistory, {
        userId,
      });
    }
    return history;
  },
});
