import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup, userA } from "./testing/harness.fixture";

async function stateOf(h: Awaited<ReturnType<typeof setup>>) {
  return await h.t.run(async (ctx) => ({
    profiles: await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", h.userAId))
      .collect(),
    items: await ctx.db
      .query("catalogItems")
      .withIndex("by_user_archived", (q) => q.eq("userId", h.userAId))
      .collect(),
  }));
}

describe("first sign-in creates an empty profile", () => {
  it("assumes nothing about the user: no catalog, no sex, the device timezone", async () => {
    const h = await setup();
    await h.t.withIdentity(userA).mutation(api.users.ensureMe, {
      analyticsConsent: false,
      timezone: "Europe/Madrid",
    });
    const { profiles, items } = await stateOf(h);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      timezone: "Europe/Madrid",
      dayCutoffHour: 4,
    });
    expect(profiles[0].sex).toBeUndefined();
    expect(profiles[0].seededAt).toBeUndefined();
    expect(items).toHaveLength(0);
  });

  it("ignores an invalid device timezone and fills it on a later sign-in", async () => {
    const h = await setup();
    const asA = h.t.withIdentity(userA);
    await asA.mutation(api.users.ensureMe, {
      analyticsConsent: false,
      timezone: "Mars/Olympus",
    });
    expect((await stateOf(h)).profiles[0].timezone).toBeUndefined();
    await asA.mutation(api.users.ensureMe, {
      analyticsConsent: false,
      timezone: "America/Lima",
    });
    expect((await stateOf(h)).profiles[0].timezone).toBe("America/Lima");
    await asA.mutation(api.users.ensureMe, {
      analyticsConsent: false,
      timezone: "Asia/Tokyo",
    });
    expect((await stateOf(h)).profiles[0].timezone).toBe("America/Lima");
  });

  it("writes no history rows for the new profile", async () => {
    const h = await setup();
    await h.t
      .withIdentity(userA)
      .mutation(api.users.ensureMe, { analyticsConsent: false });
    expect(
      await h.t.run((ctx) => ctx.db.query("writeChanges").collect()),
    ).toHaveLength(0);
  });
});
