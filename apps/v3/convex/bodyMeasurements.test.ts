import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { todayOfDefaults } from "./testing/body.fixture";
import { setup } from "./testing/harness.fixture";

describe("bodyMeasurements", () => {
  it("logs a measurement for today and reads it back as the latest", async () => {
    const h = await setup();
    const saved = await h.asA.mutation(api.bodyMeasurements.log, {
      type: "waist",
      value: 82,
    });
    expect(saved).toEqual({
      type: "waist",
      value: 82,
      logicalDay: todayOfDefaults(),
    });
    await h.asA.mutation(api.bodyMeasurements.log, {
      type: "waist",
      value: 81,
    });
    expect(
      await h.asA.query(api.bodyMeasurements.latest, { type: "waist" }),
    ).toEqual({
      value: 81,
      logicalDay: todayOfDefaults(),
    });
  });

  it("stores a photo without a value", async () => {
    const h = await setup();
    const saved = await h.asA.mutation(api.bodyMeasurements.log, {
      type: "photo",
      value: 5,
    });
    expect(saved.value).toBeNull();
  });

  it("writes once per idempotency key", async () => {
    const h = await setup();
    const args = { type: "weight", value: 75, idempotencyKey: "coach:r1:t1" };
    await h.asA.mutation(api.bodyMeasurements.log, args);
    await h.asA.mutation(api.bodyMeasurements.log, args);
    expect(
      await h.asA.query(api.bodyMeasurements.list, {
        type: "weight",
        limit: 10,
      }),
    ).toHaveLength(1);
  });

  it("rejects unknown types and invalid values", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.bodyMeasurements.log, { type: "height", value: 180 }),
    ).rejects.toThrow();
    await expect(
      h.asA.mutation(api.bodyMeasurements.log, { type: "waist", value: -1 }),
    ).rejects.toThrow();
  });

  it("logs waist and weight from the form and requires at least one", async () => {
    const h = await setup();
    await h.asA.mutation(api.bodyMeasurements.logMeasurements, {
      waist: 80,
      weight: 74,
    });
    expect(
      await h.asA.query(api.bodyMeasurements.list, { type: "waist", limit: 5 }),
    ).toHaveLength(1);
    expect(
      await h.asA.query(api.bodyMeasurements.list, {
        type: "weight",
        limit: 5,
      }),
    ).toHaveLength(1);
    await expect(
      h.asA.mutation(api.bodyMeasurements.logMeasurements, {}),
    ).rejects.toThrow("Enter at least one measurement");
  });

  it("lists by day descending and respects the limit", async () => {
    const h = await setup();
    await h.t.run(async (ctx) => {
      for (const [day, value] of [
        ["2026-11-01", 80],
        ["2026-11-03", 79],
        ["2026-11-02", 81],
      ] as const) {
        await ctx.db.insert("bodyMeasurements", {
          userId: h.userAId,
          createdAt: 1,
          type: "waist",
          value,
          logicalDay: day,
        });
      }
    });
    const rows = await h.asA.query(api.bodyMeasurements.list, {
      type: "waist",
      limit: 2,
    });
    expect(rows.map((row) => row.logicalDay)).toEqual([
      "2026-11-03",
      "2026-11-02",
    ]);
  });
});
