import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";
import {
  addMeal,
  createItem,
  DAY,
  dayOf,
  itemOf,
  NEXT_DAY,
} from "./testing/mealData.fixture";

describe("meal writes keep mealCount and timesLogged in step", () => {
  it("counts an insert and gives the count back on delete", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA);
    const first = await h.asA.mutation(api.meals.addFromCatalog, {
      itemId,
      category: "lunch",
      day: DAY,
    });
    expect(first).toMatchObject({ ok: true });
    const second = await addMeal(h.asA, itemId);
    expect((await dayOf(h.t, h.userAId, DAY))?.mealCount).toBe(2);
    expect((await itemOf(h.t, itemId))?.timesLogged).toBe(2);

    await h.asA.mutation(api.meals.remove, { id: second });
    expect((await dayOf(h.t, h.userAId, DAY))?.mealCount).toBe(1);
    expect((await itemOf(h.t, itemId))?.timesLogged).toBe(1);
    const today = await h.asA.query(api.today.get, { day: DAY });
    expect(today.meals).toHaveLength(1);
  });

  it("refuses an item without macros with the app message", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA, { protein_g: null });
    expect(
      await h.asA.mutation(api.meals.addFromCatalog, {
        itemId,
        category: "lunch",
        day: DAY,
      }),
    ).toEqual({
      ok: false,
      error: "This item has no macros yet. Edit it in the catalog first.",
    });
  });

  it("moves timesLogged and saves the alias when the coach switches the item", async () => {
    const h = await setup();
    const wrong = await createItem(h.asA, { name: "Banana Shake" });
    const right = await createItem(h.asA, {
      name: "Mango Shake",
      protein_g: 30,
    });
    const mealId = await addMeal(h.asA, wrong);
    const result = await h.asA.mutation(api.meals.correct, {
      input: {
        meal_id: mealId,
        day: DAY,
        meal_name: "Banana Shake",
        catalog_item_id: right,
        item_name: "Mango Shake",
        user_term: "gym shake",
      },
    });
    expect(result).toMatchObject({
      logged: true,
      meal: { name: "Mango Shake", protein_g: 30 },
    });
    expect((await itemOf(h.t, wrong))?.timesLogged).toBe(0);
    expect((await itemOf(h.t, right))?.timesLogged).toBe(1);
    const search = await h.asA.query(api.catalog.search, {
      queries: ["gym shake"],
    });
    expect(search.items[0]).toMatchObject({
      id: right,
      match: "alias",
      times_logged: 1,
    });
  });

  it("rejects a meal reference that names another meal", async () => {
    const h = await setup();
    const mealId = await addMeal(h.asA, await createItem(h.asA));
    const result = await h.asA.mutation(api.meals.removeLogged, {
      input: { meal_id: mealId, day: DAY, meal_name: "Pizza" },
    });
    expect(result).toMatchObject({ logged: false });
    expect((await dayOf(h.t, h.userAId, DAY))?.mealCount).toBe(1);
  });

  it("adds a composable meal from the picked components", async () => {
    const h = await setup();
    const items = await h.asA.query(api.catalog.list, {});
    const bowl = items.find((item) => item.isComposable);
    if (!bowl) throw new Error("seed has no composable item");
    const oily = bowl.components.find(
      (component) => component.fatQuality === "oily",
    );
    if (!oily) throw new Error("seed bowl has no oily component");
    const result = await h.asA.mutation(api.meals.addComposable, {
      itemId: bowl._id,
      componentKeys: [bowl.components[0].key, oily.key],
      category: "dinner",
      day: DAY,
    });
    expect(result.ok).toBe(true);
    const today = await h.asA.query(api.today.get, { day: DAY });
    expect(today.meals[0]).toMatchObject({
      name: bowl.name,
      fatQuality: "oily",
      proteinG: bowl.components[0].proteinG + oily.proteinG,
    });
  });

  it("dedupes recent meals by item and by manual name", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA);
    await addMeal(h.asA, itemId);
    await addMeal(h.asA, itemId, NEXT_DAY);
    for (const name of ["Toast", "toast "]) {
      await h.asA.mutation(api.meals.addManual, {
        name,
        category: "snack",
        day: DAY,
        proteinG: 5,
        fatG: 2,
        carbsG: 20,
      });
    }
    expect(await h.asA.query(api.meals.recent, {})).toHaveLength(2);
  });
});

describe("coach meal tools", () => {
  const logInput = (itemId: string) => ({
    item_id: itemId,
    item_name: "Test Oats Bowl",
    category: "breakfast",
  });

  it("asks for confirmation on a duplicate and logs once confirmed", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA);
    expect(
      await h.asA.mutation(api.meals.logFromCatalog, {
        day: DAY,
        input: logInput(itemId),
      }),
    ).toMatchObject({ logged: true, meal: { kcal: 370 } });
    expect(
      await h.asA.mutation(api.meals.logFromCatalog, {
        day: DAY,
        input: logInput(itemId),
      }),
    ).toMatchObject({ logged: false, needs_confirmation: true });
    await h.asA.mutation(api.meals.logFromCatalog, {
      day: DAY,
      input: { ...logInput(itemId), confirmed: true },
    });
    expect((await dayOf(h.t, h.userAId, DAY))?.mealCount).toBe(2);
  });

  it("replays a keyed write and undoes the whole run", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA);
    const key = "coach:run1:call1";
    const first = await h.asA.mutation(api.meals.logFromCatalog, {
      day: DAY,
      input: logInput(itemId),
      idempotencyKey: key,
    });
    const replay = await h.asA.mutation(api.meals.logFromCatalog, {
      day: DAY,
      input: logInput(itemId),
      idempotencyKey: key,
    });
    expect(replay).toEqual(first);
    await h.asA.mutation(api.meals.logEstimated, {
      day: DAY,
      input: {
        name: "Orange juice",
        category: "breakfast",
        protein_g: 1,
        fat_g: 0,
        carbs_g: 25,
      },
      idempotencyKey: "coach:run1:call2",
    });
    expect((await dayOf(h.t, h.userAId, DAY))?.mealCount).toBe(2);

    expect(await h.asA.mutation(api.undo.undoRun, { runId: "run1" })).toEqual({
      ok: true,
      undone: 2,
    });
    expect((await dayOf(h.t, h.userAId, DAY))?.mealCount).toBe(0);
    expect((await itemOf(h.t, itemId))?.timesLogged).toBe(0);
    expect(await h.asA.mutation(api.undo.undoRun, { runId: "run1" })).toEqual({
      ok: true,
      undone: 2,
    });
    expect(await h.asA.mutation(api.undo.undoRun, { runId: "run2" })).toEqual({
      ok: false,
      reason: "nothing",
    });
  });

  it("refuses to undo a run whose meal was edited afterwards", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA);
    await h.asA.mutation(api.meals.logFromCatalog, {
      day: DAY,
      input: logInput(itemId),
      idempotencyKey: "coach:run3:call1",
    });
    const [meal] = (await h.asA.query(api.today.get, { day: DAY })).meals;
    await h.asA.mutation(api.meals.update, {
      id: meal._id,
      name: "Edited",
      category: "breakfast",
      proteinG: 1,
      fatG: 1,
      carbsG: 1,
    });
    expect(await h.asA.mutation(api.undo.undoRun, { runId: "run3" })).toEqual({
      ok: false,
      reason: "changed",
    });
  });

  it("rejects an unknown based_on item for an estimated meal", async () => {
    const h = await setup();
    expect(
      await h.asA.mutation(api.meals.logEstimated, {
        day: DAY,
        input: {
          name: "Soup",
          category: "lunch",
          protein_g: 5,
          fat_g: 5,
          carbs_g: 5,
          based_on_item_id: "missing",
        },
      }),
    ).toMatchObject({ logged: false });
  });
});
