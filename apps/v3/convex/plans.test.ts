import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { applyDuePlans } from "./model/plans";
import { getProfile, targetsFromProfile } from "./model/profiles";
import { daysAgo } from "./testing/body.fixture";
import type { Harness } from "./testing/harness.fixture";
import { setup } from "./testing/harness.fixture";
import { ownedFixtures } from "./testing/tables.fixture";

async function insertPlan(
  h: Harness,
  userId: Id<"users">,
  effectiveFrom: string,
  proteinTarget: number,
  createdAt = 1,
) {
  return await h.t.run((ctx) =>
    ctx.db.insert("plans", {
      ...ownedFixtures.plans({ userId }),
      effectiveFrom,
      proteinTarget,
      createdAt,
    }),
  );
}

describe("plans", () => {
  it("returns the newest live plan in effect on a day", async () => {
    const h = await setup();
    await insertPlan(h, h.userAId, "2026-11-01", 150);
    await insertPlan(h, h.userAId, "2026-11-10", 160, 1);
    await insertPlan(h, h.userAId, "2026-11-10", 165, 2);
    const deleted = await insertPlan(h, h.userAId, "2026-11-12", 170);
    await h.t.run((ctx) => ctx.db.patch("plans", deleted, { deletedAt: 1 }));
    await insertPlan(h, h.userAId, "2026-11-20", 180);
    expect(
      (await h.asA.query(api.plans.forDay, { day: "2026-11-15" }))
        ?.proteinTarget,
    ).toBe(165);
    expect(
      await h.asA.query(api.plans.forDay, { day: "2026-10-01" }),
    ).toBeNull();
    expect(
      await h.asB.query(api.plans.forDay, { day: "2026-11-15" }),
    ).toBeNull();
  });

  it("syncs the profile targets with the plan in effect today", async () => {
    const h = await setup();
    await insertPlan(h, h.userAId, daysAgo(3), 175);
    const run = () =>
      h.t.run(async (ctx) => {
        const user = await ctx.db.get("users", h.userAId);
        if (!user) throw new Error("missing user");
        return await applyDuePlans({ ...ctx, user, write: { source: "cron" } });
      });
    expect(await run()).toBe(true);
    expect(await run()).toBe(false);
    const targets = await h.t.run(async (ctx) => {
      const profile = await getProfile(ctx, h.userAId);
      return profile ? targetsFromProfile(profile) : null;
    });
    expect(targets?.protein_target).toBe(175);
  });
});
