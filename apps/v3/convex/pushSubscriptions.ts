import { ConvexError, v } from "convex/values";
import { isPushServiceEndpoint } from "@/lib/pushEndpoint";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./functions";

export interface PushSubscriptionView {
  endpoint: string;
  p256dh: string;
  auth: string;
}

async function subscriptionsAt(
  ctx: QueryCtx,
  userId: Id<"users">,
  endpoint: string,
) {
  return await ctx.db
    .query("pushSubscriptions")
    .withIndex("by_user_endpoint", (q) =>
      q.eq("userId", userId).eq("endpoint", endpoint),
    )
    .collect();
}

export const save = userMutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, { endpoint, p256dh, auth }) => {
    if (!isPushServiceEndpoint(endpoint)) {
      throw new ConvexError("Not a push service endpoint");
    }
    if (!p256dh || !auth) throw new ConvexError("Push keys are required");
    const [existing, ...duplicates] = await subscriptionsAt(
      ctx,
      ctx.user._id,
      endpoint,
    );
    for (const duplicate of duplicates) {
      await ctx.db.delete("pushSubscriptions", duplicate._id);
    }
    if (existing) {
      await ctx.db.patch("pushSubscriptions", existing._id, { p256dh, auth });
      return;
    }
    await ctx.db.insert("pushSubscriptions", {
      userId: ctx.user._id,
      createdAt: Date.now(),
      endpoint,
      p256dh,
      auth,
    });
  },
});

export const remove = userMutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    for (const row of await subscriptionsAt(ctx, ctx.user._id, endpoint)) {
      await ctx.db.delete("pushSubscriptions", row._id);
    }
  },
});

export const listMine = userQuery({
  args: {},
  handler: async (ctx): Promise<PushSubscriptionView[]> => {
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_user_endpoint", (q) => q.eq("userId", ctx.user._id))
      .collect();
    return rows.map(({ endpoint, p256dh, auth }) => ({
      endpoint,
      p256dh,
      auth,
    }));
  },
});
