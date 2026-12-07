import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";

describe("healthEvents.list", () => {
  it("returns open events newest first, hides tombstones, and honours the limit", async () => {
    const { t, asA, userAId } = await setup();
    await t.run(async (ctx) => {
      const base = {
        userId: userAId,
        createdAt: 1,
        updatedAt: 1,
        kind: "injury",
      };
      await ctx.db.insert("healthEvents", {
        ...base,
        title: "Old knee",
        startedOn: "2026-10-01",
      });
      await ctx.db.insert("healthEvents", {
        ...base,
        title: "Cold",
        startedOn: "2026-11-01",
        resolvedOn: "2026-11-05",
      });
      await ctx.db.insert("healthEvents", {
        ...base,
        title: "Back",
        startedOn: "2026-12-01",
      });
      await ctx.db.insert("healthEvents", {
        ...base,
        title: "Gone",
        startedOn: "2026-12-02",
        deletedAt: 5,
      });
    });
    const open = await asA.query(api.healthEvents.list, {
      includeResolved: false,
      limit: 20,
    });
    expect(open.map((event) => event.title)).toEqual(["Back", "Old knee"]);
    const all = await asA.query(api.healthEvents.list, {
      includeResolved: true,
      limit: 2,
    });
    expect(all.map((event) => event.title)).toEqual(["Back", "Cold"]);
    expect(all[1]).toMatchObject({ resolvedOn: "2026-11-05", details: null });
  });
});
