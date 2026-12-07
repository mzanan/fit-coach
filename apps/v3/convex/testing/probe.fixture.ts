import { v } from "convex/values";
import { internalUserQuery, userMutation, userQuery } from "../functions";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { getOwned, requireOwned } from "../model/ownership";

function listForUser(ctx: QueryCtx, userId: Id<"users">) {
  return ctx.db
    .query("probe")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

export const add = userMutation({
  args: { label: v.string() },
  handler: async (ctx, { label }) =>
    ctx.db.insert("probe", { userId: ctx.user._id, label }),
});

export const remove = userMutation({
  args: { probeId: v.id("probe") },
  handler: async (ctx, { probeId }) => {
    await requireOwned(ctx, probeId, ctx.user._id);
    await ctx.db.delete(probeId);
  },
});

export const listMine = userQuery({
  args: {},
  handler: async (ctx) => listForUser(ctx, ctx.user._id),
});

export const get = userQuery({
  args: { probeId: v.id("probe") },
  handler: async (ctx, { probeId }) => getOwned(ctx, probeId, ctx.user._id),
});

export const listMineInternal = internalUserQuery({
  args: {},
  handler: async (ctx) => listForUser(ctx, ctx.user._id),
});
