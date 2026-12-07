import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";
import {
  addMeal,
  createItem,
  DAY,
  dayOf,
  NEXT_DAY,
} from "./testing/mealData.fixture";

describe("days", () => {
  it("inserts auto meals once when the day is first ensured", async () => {
    const h = await setup();
    await createItem(h.asA, {
      name: "Morning Coffee",
      auto_day_type: "any",
      auto_category: "breakfast",
    });
    const day = await h.asA.mutation(api.days.ensure, { day: DAY });
    expect(day.mealCount).toBe(1);
    await h.asA.mutation(api.days.ensure, { day: DAY });
    const today = await h.asA.query(api.today.get, { day: DAY });
    expect(today.meals.map((meal) => meal.name)).toEqual(["Morning Coffee"]);
    expect(today.summary).toBeNull();
  });

  it("still inserts auto meals when a meal created the day row first", async () => {
    const h = await setup();
    await createItem(h.asA, {
      name: "Morning Coffee",
      auto_day_type: "any",
      auto_category: "breakfast",
    });
    await addMeal(h.asA, await createItem(h.asA));
    expect((await dayOf(h.t, h.userAId, DAY))?.autoMealsPending).toBe(true);
    const day = await h.asA.mutation(api.days.ensure, { day: DAY });
    expect(day).toMatchObject({ mealCount: 2 });
    expect(day.autoMealsPending).toBeUndefined();
  });

  it("closes once and keeps the first close time on later updates", async () => {
    const h = await setup();
    const closed = await h.asA.mutation(api.days.close, {
      day: DAY,
      steps: 8000,
      notes: "ok",
    });
    expect(closed).toMatchObject({ steps: 8000, notes: "ok" });
    const again = await h.asA.mutation(api.days.close, {
      day: DAY,
      steps: 9000,
      notes: null,
    });
    expect(again.closedAt).toBe(closed.closedAt);
    expect(again).toMatchObject({ steps: 9000 });
    expect(again.notes).toBeUndefined();
    await expect(
      h.asA.mutation(api.days.close, { day: DAY, steps: -1 }),
    ).rejects.toThrow(/steps/);
  });

  it("lists the days of a range and returns null for a missing day", async () => {
    const h = await setup();
    await h.asA.mutation(api.days.ensure, { day: DAY });
    await h.asA.mutation(api.days.ensure, { day: NEXT_DAY });
    expect(
      await h.asA.query(api.days.range, { fromDay: DAY, toDay: NEXT_DAY }),
    ).toHaveLength(2);
    expect(await h.asA.query(api.days.get, { day: "2026-01-01" })).toBeNull();
  });

  it("reports totals against targets once the profile has them", async () => {
    const h = await setup();
    await h.t.run(async (ctx) => {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", h.userAId))
        .unique();
      if (!profile) throw new Error("no profile");
      await ctx.db.patch("profiles", profile._id, {
        proteinTarget: 150,
        fatFloor: 40,
        fatMin: 50,
        fatMax: 70,
        carbsGym: 250,
        carbsRest: 150,
        caloriesTarget: 2400,
        caloriesRest: 2000,
      });
    });
    await addMeal(h.asA, await createItem(h.asA));
    const today = await h.asA.query(api.today.get, { day: DAY });
    expect(today.totals).toMatchObject({
      protein_g: 20,
      fat_g: 10,
      carbs_g: 50,
    });
    expect(today.targets?.protein_target).toBe(150);
    expect(today.summary).not.toBeNull();
  });

  it("composes the day detail for the coach", async () => {
    const h = await setup();
    await addMeal(h.asA, await createItem(h.asA));
    await h.asA.mutation(api.days.close, { day: DAY, steps: 7000 });
    const detail = await h.asA.query(api.today.detail, { day: DAY });
    expect(detail).toMatchObject({
      day: DAY,
      steps: 7000,
      closed: true,
      totals: { protein_g: 20, kcal: 370 },
      plan: null,
      targets: null,
      workout: null,
    });
    expect(detail.meals[0]).toMatchObject({
      name: "Test Oats Bowl",
      category: "lunch",
    });
  });
});
