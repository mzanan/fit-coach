import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { daysAgo, todayOfDefaults } from "./testing/body.fixture";
import { setup } from "./testing/harness.fixture";

describe("fatigueLogs", () => {
  it("keeps one log per moment and only overwrites the fields passed", async () => {
    const h = await setup();
    await h.asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      sleepHours: 6,
    });
    await h.asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      score: 4,
    });
    const rows = await h.asA.query(api.fatigueLogs.day, {
      day: todayOfDefaults(),
    });
    expect(rows).toEqual([
      {
        logicalDay: todayOfDefaults(),
        timeOfDay: "morning",
        score: 4,
        sleepHours: 6,
        sleepLocation: null,
      },
    ]);
  });

  it("starts a new log when the existing one is tombstoned", async () => {
    const h = await setup();
    const id = await h.asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      score: 2,
    });
    await h.t.run((ctx) => ctx.db.patch("fatigueLogs", id, { deletedAt: 1 }));
    await h.asA.mutation(api.fatigueLogs.save, {
      timeOfDay: "morning",
      sleepHours: 7,
    });
    const rows = await h.asA.query(api.fatigueLogs.day, {
      day: todayOfDefaults(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ score: null, sleepHours: 7 });
  });

  it("rejects an unknown moment or score", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.fatigueLogs.save, { timeOfDay: "night", score: 3 }),
    ).rejects.toThrow();
    await expect(
      h.asA.mutation(api.fatigueLogs.save, { timeOfDay: "morning", score: 9 }),
    ).rejects.toThrow();
  });

  it("averages scored logs since a day", async () => {
    const h = await setup();
    await h.t.run(async (ctx) => {
      for (const [day, score] of [
        [daysAgo(1), 2],
        [daysAgo(2), 4],
        [daysAgo(30), 1],
      ] as const) {
        await ctx.db.insert("fatigueLogs", {
          userId: h.userAId,
          createdAt: 1,
          logicalDay: day,
          timeOfDay: "morning",
          score,
        });
      }
    });
    expect(
      await h.asA.query(api.fatigueLogs.recentAverage, { since: daysAgo(13) }),
    ).toEqual({
      average: 3,
      count: 2,
    });
    expect(
      await h.asB.query(api.fatigueLogs.recentAverage, { since: daysAgo(13) }),
    ).toBeNull();
  });
});
