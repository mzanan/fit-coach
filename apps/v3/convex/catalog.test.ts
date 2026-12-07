import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";
import { createItem, itemOf } from "./testing/mealData.fixture";
import { componentKey } from "./testing/embeddedKeys.fixture";

describe("catalog", () => {
  it("requires auto_category with auto_day_type", async () => {
    const h = await setup();
    await expect(createItem(h.asA, { auto_day_type: "gym" })).rejects.toThrow(
      /auto_category is required when auto_day_type is set/,
    );
  });

  it("updates, archives and lists only live, active items", async () => {
    const h = await setup();
    const id = await createItem(h.asA, { closed_weekdays: [0, 6] });
    expect((await itemOf(h.t, id))?.closedWeekdays).toBe("0,6");
    await h.asA.mutation(api.catalog.update, {
      id,
      input: {
        name: "Renamed Bowl",
        place: "  Home  ",
        protein_g: 25,
        fat_g: 10,
        carbs_g: 50,
      },
    });
    expect(await itemOf(h.t, id)).toMatchObject({
      name: "Renamed Bowl",
      place: "Home",
    });
    await h.asA.mutation(api.catalog.archiveOne, { id });
    const names = (await h.asA.query(api.catalog.list, {})).map(
      (item) => item.name,
    );
    expect(names).not.toContain("Renamed Bowl");
  });

  it("counts only the caller's items in bulk writes and clears the rest", async () => {
    const h = await setup();
    const mine = await createItem(h.asA);
    const theirs = await createItem(h.asB);
    expect(
      await h.asA.mutation(api.catalog.bulkArchive, { ids: [mine, theirs] }),
    ).toEqual({
      count: 1,
    });
    expect((await itemOf(h.t, theirs))?.archived).toBe(false);
    const live = (await h.asA.query(api.catalog.list, {})).length;
    expect(await h.asA.mutation(api.catalog.clear, { mode: "delete" })).toEqual(
      { count: live },
    );
    expect(await h.asA.query(api.catalog.list, {})).toEqual([]);
    expect((await itemOf(h.t, mine))?.deletedAt).toBeUndefined();
  });

  it("edits components of a composable item by index", async () => {
    const h = await setup();
    const bowl = (await h.asA.query(api.catalog.list, {})).find(
      (item) => item.isComposable,
    );
    if (!bowl) throw new Error("seed has no composable item");
    const count = bowl.components.length;
    const component = {
      name: "Tofu",
      group_name: "protein",
      protein_g: 12,
      fat_g: 6,
      carbs_g: 2,
    };
    await h.asA.mutation(api.catalog.addComponent, {
      itemId: bowl._id,
      input: component,
    });
    await h.asA.mutation(api.catalog.updateComponent, {
      itemId: bowl._id,
      key: await componentKey(h, bowl._id, count),
      input: { ...component, protein_g: 14 },
    });
    await h.asA.mutation(api.catalog.removeComponent, {
      itemId: bowl._id,
      key: await componentKey(h, bowl._id, 0),
    });
    const after = await itemOf(h.t, bowl._id);
    expect(after?.components).toHaveLength(count);
    expect(after?.components.at(-1)).toMatchObject({
      name: "Tofu",
      proteinG: 14,
      sort: count,
    });
    await expect(
      h.asA.mutation(api.catalog.addComponent, {
        itemId: await createItem(h.asA),
        input: component,
      }),
    ).rejects.toThrow(/Not found/);
  });

  it("searches with the lexical matcher and samples when nothing matches", async () => {
    const h = await setup();
    await createItem(h.asA, { name: "Chicken Rice Bowl" });
    const hit = await h.asA.query(api.catalog.search, {
      queries: ["chicken rice"],
    });
    expect(hit.query_matched).toBe(true);
    expect(hit.items[0]).toMatchObject({
      name: "Chicken Rice Bowl",
      match: "strong",
    });
    const miss = await h.asA.query(api.catalog.search, { queries: ["zzzz"] });
    expect(miss).toMatchObject({ query_matched: false, best_match: "none" });
    expect(miss.items.every((item) => item.match === "sample")).toBe(true);
  });

  it("resolves a catalog meal with scaled macros and size name", async () => {
    const h = await setup();
    const itemId = await createItem(h.asA, { name: "100G Chicken" });
    const resolved = await h.asA.query(api.catalog.resolve, {
      itemId,
      portions: 1.5,
    });
    expect(resolved).toMatchObject({
      ok: true,
      meal: { protein_g: 30, fat_g: 15, carbs_g: 75 },
    });
    expect(
      await h.asA.query(api.catalog.resolve, { itemId, itemName: "Pizza" }),
    ).toMatchObject({ ok: false, reason: "name_mismatch" });
  });
});
