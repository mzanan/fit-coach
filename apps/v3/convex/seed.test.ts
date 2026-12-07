import { describe, expect, it } from "vitest";
import { SEED_CATALOG } from "@/lib/seedData";
import { api } from "./_generated/api";
import { setup, userA } from "./testing/harness.fixture";

describe("first sign-in seeds the profile and the catalog", () => {
  it("creates one profile with defaults and the seed catalog, once", async () => {
    const h = await setup();
    await h.t
      .withIdentity(userA)
      .mutation(api.users.ensureMe, { analyticsConsent: false });
    const { profiles, items } = await h.t.run(async (ctx) => ({
      profiles: await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", h.userAId))
        .collect(),
      items: await ctx.db
        .query("catalogItems")
        .withIndex("by_user_archived", (q) => q.eq("userId", h.userAId))
        .collect(),
    }));
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      sex: "male",
      timezone: "Asia/Ho_Chi_Minh",
      dayCutoffHour: 4,
    });
    expect(profiles[0].seededAt).toBeDefined();
    expect(items).toHaveLength(SEED_CATALOG.length);
    const composable = SEED_CATALOG.find((item) => item.components?.length);
    if (composable) {
      expect(
        items.find((item) => item.name === composable.name)?.components,
      ).toHaveLength(composable.components?.length ?? 0);
    }
  });

  it("writes no history rows for the seed", async () => {
    const h = await setup();
    expect(
      await h.t.run((ctx) => ctx.db.query("writeChanges").collect()),
    ).toHaveLength(0);
  });
});
