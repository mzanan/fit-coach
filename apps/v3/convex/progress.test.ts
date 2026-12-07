import { describe, expect, it } from "vitest";
import { noonOfDayMs } from "@/lib/bodyInputs";
import { api } from "./_generated/api";
import {
  insertMeal,
  insertScanAt,
  insertWorkout,
} from "./testing/body.fixture";
import { setup } from "./testing/harness.fixture";
import { ownedFixtures } from "./testing/tables.fixture";

const today = "2026-12-06";

describe("progress", () => {
  it("summarizes logging, fatigue, measurements and scans", async () => {
    const h = await setup();
    await insertMeal(h, h.userAId, "2026-11-10");
    await insertWorkout(h, h.userAId, "2026-11-05");
    await insertScanAt(h, h.userAId, noonOfDayMs("2026-11-01"), 80);
    await insertScanAt(h, h.userAId, noonOfDayMs("2026-12-01"), 78);
    await h.t.run(async (ctx) => {
      await ctx.db.insert("days", {
        ...ownedFixtures.days({ userId: h.userAId }),
        logicalDay: "2026-11-10",
        mealCount: 1,
      });
      await ctx.db.insert("fatigueLogs", {
        userId: h.userAId,
        createdAt: 1,
        logicalDay: "2026-12-05",
        timeOfDay: "morning",
        score: 3,
      });
      await ctx.db.insert("fatigueLogs", {
        userId: h.userAId,
        createdAt: 1,
        logicalDay: "2026-11-01",
        timeOfDay: "morning",
        score: 1,
      });
      await ctx.db.insert("bodyMeasurements", {
        userId: h.userAId,
        createdAt: 1,
        type: "waist",
        value: 81,
        logicalDay: "2026-12-02",
      });
    });
    const overview = await h.asA.query(api.progress.overview, { today });
    expect(overview.firstLoggedDay).toBe("2026-11-05");
    expect(overview.daysWithMealsLogged).toBe(1);
    expect(overview.fatigue).toEqual({ average: 3, count: 1 });
    expect(overview.latestWaist).toEqual({
      value: 81,
      logicalDay: "2026-12-02",
    });
    expect(overview.latestWeight).toBeNull();
    expect(overview.scans.map((scan) => scan.weightKg)).toEqual([78, 80]);

    const empty = await h.asB.query(api.progress.overview, { today });
    expect(empty).toMatchObject({
      firstLoggedDay: null,
      daysWithMealsLogged: 0,
      fatigue: null,
      scans: [],
    });
  });
});
