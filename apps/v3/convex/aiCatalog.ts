import { v } from "convex/values";
import { internalSystemMutation, internalSystemQuery } from "./functions";

export const cached = internalSystemQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }): Promise<string | null> => {
    const row = await ctx.db
      .query("modelCatalogCache")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    return row && row.expiresAt > Date.now() ? row.value : null;
  },
});

export const store = internalSystemMutation({
  args: { key: v.string(), value: v.string(), ttlSeconds: v.number() },
  handler: async (ctx, { key, value, ttlSeconds }) => {
    const expiresAt = Date.now() + ttlSeconds * 1000;
    const row = await ctx.db
      .query("modelCatalogCache")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (row) {
      await ctx.db.patch("modelCatalogCache", row._id, { value, expiresAt });
    } else {
      await ctx.db.insert("modelCatalogCache", { key, value, expiresAt });
    }
  },
});
