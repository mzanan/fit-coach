import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";

describe("rules", () => {
  it("keeps one active rule per key and lists the newest first", async () => {
    const { t, asA, userAId } = await setup();
    await asA.mutation(api.rules.save, { key: "location", value: "Hanoi" });
    await asA.mutation(api.rules.save, { key: "cadence", value: "weekly" });
    await asA.mutation(api.rules.save, { key: "location", value: "Da Nang" });

    expect(
      await asA.query(api.rules.getActive, { key: "location" }),
    ).toMatchObject({
      key: "location",
      value: "Da Nang",
    });
    expect(
      (await asA.query(api.rules.listActive, {})).map((rule) => rule.key),
    ).toEqual(["location", "cadence"]);
    const rows = await t.run((ctx) =>
      ctx.db
        .query("userRules")
        .withIndex("by_user_active_key", (q) =>
          q.eq("userId", userAId).eq("active", true).eq("key", "location"),
        )
        .collect(),
    );
    expect(rows).toHaveLength(1);
  });

  it("ignores tombstoned rules", async () => {
    const { t, asA } = await setup();
    await asA.mutation(api.rules.save, { key: "location", value: "Hanoi" });
    await t.run(async (ctx) => {
      const [rule] = await ctx.db.query("userRules").collect();
      await ctx.db.patch("userRules", rule._id, { deletedAt: 1 });
    });
    expect(
      await asA.query(api.rules.getActive, { key: "location" }),
    ).toBeNull();
    await asA.mutation(api.rules.save, { key: "location", value: "Hue" });
    expect(await asA.query(api.rules.listActive, {})).toHaveLength(1);
  });

  it("replays a keyed save once", async () => {
    const { t, asA } = await setup();
    const args = {
      key: "location",
      value: "Hanoi",
      idempotencyKey: "coach:r1:c1",
    };
    const first = await asA.mutation(api.rules.save, args);
    expect(await asA.mutation(api.rules.save, args)).toEqual(first);
    expect(
      await t.run((ctx) => ctx.db.query("userRules").collect()),
    ).toHaveLength(1);
  });

  it("rejects an empty or long key", async () => {
    const { asA } = await setup();
    await expect(
      asA.mutation(api.rules.save, { key: "", value: "x" }),
    ).rejects.toThrow("Rule keys");
    await expect(
      asA.mutation(api.rules.save, { key: "k".repeat(41), value: "x" }),
    ).rejects.toThrow("Rule keys");
  });
});
