import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";
import { addMeal, createItem, DAY } from "../mealData.fixture";

const manual = {
  name: "a-secret",
  category: "lunch",
  day: DAY,
  proteinG: 1,
  fatG: 1,
  carbsG: 1,
};

async function mealOfA(h: Parameters<IsolationCases[string]>[0]) {
  const itemId = await createItem(h.asA, { name: "A Secret Bowl" });
  return { itemId, mealId: await addMeal(h.asA, itemId) };
}

async function bMeals(h: Parameters<IsolationCases[string]>[0]) {
  return (await h.asB.query(api.today.get, { day: DAY })).meals;
}

async function aMealCount(h: Parameters<IsolationCases[string]>[0]) {
  return (await h.asA.query(api.today.get, { day: DAY })).meals.length;
}

export const isolationCases: IsolationCases = {
  "days:get": async (h) => {
    await h.asA.mutation(api.days.ensure, { day: DAY });
    expect(await h.asB.query(api.days.get, { day: DAY })).toBeNull();
  },
  "days:range": async (h) => {
    await h.asA.mutation(api.days.ensure, { day: DAY });
    expect(
      await h.asB.query(api.days.range, { fromDay: DAY, toDay: DAY }),
    ).toEqual([]);
  },
  "days:ensure": async (h) => {
    await createItem(h.asA, {
      auto_day_type: "any",
      auto_category: "breakfast",
    });
    const day = await h.asB.mutation(api.days.ensure, { day: DAY });
    expect(day.userId).toBe(h.userBId);
    expect(day.mealCount).toBe(0);
  },
  "days:close": async (h) => {
    await h.asA.mutation(api.days.close, { day: DAY, steps: 100 });
    const day = await h.asB.mutation(api.days.close, { day: DAY, steps: 5 });
    expect(day).toMatchObject({ userId: h.userBId, steps: 5 });
    expect((await h.asA.query(api.days.get, { day: DAY }))?.steps).toBe(100);
  },
  "today:get": async (h) => {
    await mealOfA(h);
    expect(await bMeals(h)).toEqual([]);
  },
  "today:detail": async (h) => {
    await mealOfA(h);
    await h.asA.mutation(api.days.close, { day: DAY, steps: 100 });
    const detail = await h.asB.query(api.today.detail, { day: DAY });
    expect(detail).toMatchObject({
      meals: [],
      steps: null,
      closed: false,
      workout: null,
    });
  },
  "meals:recent": async (h) => {
    await mealOfA(h);
    expect(await h.asB.query(api.meals.recent, {})).toEqual([]);
  },
  "meals:proteinByDay": async (h) => {
    await mealOfA(h);
    expect(await h.asB.query(api.meals.proteinByDay, { days: [DAY] })).toEqual(
      [],
    );
  },
  "meals:addFromCatalog": async (h) => {
    const { itemId } = await mealOfA(h);
    expect(
      await h.asB.mutation(api.meals.addFromCatalog, {
        itemId,
        category: "lunch",
        day: DAY,
      }),
    ).toMatchObject({ ok: false });
  },
  "meals:addComposable": async (h) => {
    const bowl = (await h.asA.query(api.catalog.list, {})).find(
      (item) => item.isComposable,
    );
    if (!bowl) throw new Error("seed has no composable item");
    await expect(
      h.asB.mutation(api.meals.addComposable, {
        itemId: bowl._id,
        componentKeys: [bowl.components[0].key],
        category: "lunch",
        day: DAY,
      }),
    ).rejects.toThrow(/Not found/);
  },
  "meals:addManual": async (h) => {
    await h.asA.mutation(api.meals.addManual, manual);
    expect(await bMeals(h)).toEqual([]);
  },
  "meals:update": async (h) => {
    const { mealId } = await mealOfA(h);
    await expect(
      h.asB.mutation(api.meals.update, {
        id: mealId,
        name: "hijack",
        category: "lunch",
        proteinG: 1,
        fatG: 1,
        carbsG: 1,
      }),
    ).rejects.toThrow(/Not found/);
  },
  "meals:repeat": async (h) => {
    const { mealId } = await mealOfA(h);
    await expect(
      h.asB.mutation(api.meals.repeat, { mealId, category: "lunch", day: DAY }),
    ).rejects.toThrow(/Not found/);
  },
  "meals:remove": async (h) => {
    const { mealId } = await mealOfA(h);
    await h.asB.mutation(api.meals.remove, { id: mealId });
    expect(await aMealCount(h)).toBe(1);
  },
  "meals:logFromCatalog": async (h) => {
    const { itemId } = await mealOfA(h);
    expect(
      await h.asB.mutation(api.meals.logFromCatalog, {
        day: DAY,
        input: {
          item_id: itemId,
          item_name: "A Secret Bowl",
          category: "lunch",
        },
      }),
    ).toMatchObject({ logged: false, error: "Catalog item not found" });
  },
  "meals:logEstimated": async (h) => {
    const { itemId } = await mealOfA(h);
    expect(
      await h.asB.mutation(api.meals.logEstimated, {
        day: DAY,
        input: {
          name: "x",
          category: "lunch",
          protein_g: 1,
          fat_g: 1,
          carbs_g: 1,
          based_on_item_id: itemId,
        },
      }),
    ).toMatchObject({ logged: false });
  },
  "meals:correct": async (h) => {
    const { mealId } = await mealOfA(h);
    expect(
      await h.asB.mutation(api.meals.correct, {
        input: {
          meal_id: mealId,
          day: DAY,
          meal_name: "A Secret Bowl",
          scale: 2,
        },
      }),
    ).toMatchObject({ logged: false });
  },
  "meals:removeLogged": async (h) => {
    const { mealId } = await mealOfA(h);
    expect(
      await h.asB.mutation(api.meals.removeLogged, {
        input: { meal_id: mealId, day: DAY, meal_name: "A Secret Bowl" },
      }),
    ).toMatchObject({ logged: false });
    expect(await aMealCount(h)).toBe(1);
  },
  "undo:undoRun": async (h) => {
    const itemId = await createItem(h.asA, { name: "A Secret Bowl" });
    await h.asA.mutation(api.meals.logFromCatalog, {
      day: DAY,
      input: { item_id: itemId, item_name: "A Secret Bowl", category: "lunch" },
      idempotencyKey: "coach:shared:1",
    });
    expect(await h.asB.mutation(api.undo.undoRun, { runId: "shared" })).toEqual(
      {
        ok: false,
        reason: "nothing",
      },
    );
    expect(await aMealCount(h)).toBe(1);
  },
};
