import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";
import { createItem, itemOf } from "../mealData.fixture";
import { componentKey } from "../embeddedKeys.fixture";

const component = {
  name: "x",
  group_name: "protein",
  protein_g: 1,
  fat_g: 1,
  carbs_g: 1,
};

async function bowlOfA(h: Parameters<IsolationCases[string]>[0]) {
  const bowl = (await h.asA.query(api.catalog.list, {})).find(
    (item) => item.isComposable,
  );
  if (!bowl) throw new Error("seed has no composable item");
  return bowl;
}

export const isolationCases: IsolationCases = {
  "catalog:list": async (h) => {
    await createItem(h.asA, { name: "A Secret Bowl" });
    const names = (await h.asB.query(api.catalog.list, {})).map(
      (item) => item.name,
    );
    expect(names).not.toContain("A Secret Bowl");
    expect(
      (await h.asB.query(api.catalog.list, {})).every(
        (item) => item.userId === h.userBId,
      ),
    ).toBe(true);
  },
  "catalog:search": async (h) => {
    await createItem(h.asA, { name: "A Secret Bowl" });
    const result = await h.asB.query(api.catalog.search, {
      queries: ["secret bowl"],
    });
    expect(result.items.map((item) => item.name)).not.toContain(
      "A Secret Bowl",
    );
  },
  "catalog:sizeVariants": async (h) => {
    const id = await createItem(h.asA, { name: "100G Secret Bowl" });
    await createItem(h.asA, { name: "200G Secret Bowl" });
    expect(
      await h.asA.query(api.catalog.sizeVariants, {
        id,
        name: "100G Secret Bowl",
      }),
    ).toHaveLength(1);
    expect(
      await h.asB.query(api.catalog.sizeVariants, {
        id,
        name: "100G Secret Bowl",
      }),
    ).toEqual([]);
  },
  "catalog:resolve": async (h) => {
    const itemId = await createItem(h.asA);
    expect(await h.asB.query(api.catalog.resolve, { itemId })).toMatchObject({
      ok: false,
      reason: "not_found",
    });
  },
  "catalog:create": async (h) => {
    const id = await createItem(h.asA, { name: "A Secret Bowl" });
    expect((await itemOf(h.t, id))?.userId).toBe(h.userAId);
    expect(
      (await h.asB.query(api.catalog.list, {})).map((item) => item._id),
    ).not.toContain(id);
  },
  "catalog:update": async (h) => {
    const id = await createItem(h.asA);
    await expect(
      h.asB.mutation(api.catalog.update, { id, input: { name: "hijack" } }),
    ).rejects.toThrow(/Not found/);
  },
  "catalog:archiveOne": async (h) => {
    const id = await createItem(h.asA);
    await h.asB.mutation(api.catalog.archiveOne, { id });
    expect((await itemOf(h.t, id))?.archived).toBe(false);
  },
  "catalog:bulkArchive": async (h) => {
    const id = await createItem(h.asA);
    expect(
      await h.asB.mutation(api.catalog.bulkArchive, { ids: [id] }),
    ).toEqual({ count: 0 });
  },
  "catalog:bulkRemove": async (h) => {
    const id = await createItem(h.asA);
    expect(await h.asB.mutation(api.catalog.bulkRemove, { ids: [id] })).toEqual(
      { count: 0 },
    );
    expect((await itemOf(h.t, id))?.deletedAt).toBeUndefined();
  },
  "catalog:clear": async (h) => {
    const id = await createItem(h.asA);
    await h.asB.mutation(api.catalog.clear, { mode: "delete" });
    expect((await itemOf(h.t, id))?.deletedAt).toBeUndefined();
  },
  "catalog:addComponent": async (h) => {
    const bowl = await bowlOfA(h);
    await expect(
      h.asB.mutation(api.catalog.addComponent, {
        itemId: bowl._id,
        input: component,
      }),
    ).rejects.toThrow(/Not found/);
  },
  "catalog:updateComponent": async (h) => {
    const bowl = await bowlOfA(h);
    await expect(
      h.asB.mutation(api.catalog.updateComponent, {
        itemId: bowl._id,
        key: await componentKey(h, bowl._id, 0),
        input: component,
      }),
    ).rejects.toThrow(/Not found/);
  },
  "catalog:removeComponent": async (h) => {
    const bowl = await bowlOfA(h);
    await expect(
      h.asB.mutation(api.catalog.removeComponent, {
        itemId: bowl._id,
        key: await componentKey(h, bowl._id, 0),
      }),
    ).rejects.toThrow(/Not found/);
  },
};
