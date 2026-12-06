import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import { ownedFixtures } from "./testing/tables.fixture";
import {
  changesOf,
  fixture,
  setup,
  withoutOwner,
  type Harness,
} from "./testing/harness.fixture";

async function insertMeal(h: Harness): Promise<Id<"meals">> {
  const id = await h.asA.mutation(fixture.insert, {
    table: "meals",
    fields: withoutOwner(ownedFixtures.meals({ userId: h.userAId })),
  });
  return id as Id<"meals">;
}

async function mealOf(h: Harness, id: Id<"meals">) {
  return await h.t.run((ctx) => ctx.db.get("meals", id));
}

describe("undo restores the state before a receipt", () => {
  it("restores the previous value of an updated document", async () => {
    const h = await setup();
    const id = await insertMeal(h);
    await h.asA.mutation(fixture.writeWithKey, {
      key: "coach:r1:t1",
      table: "meals",
      id,
      fields: { name: "Pho" },
    });
    expect(await mealOf(h, id)).toMatchObject({ name: "Pho" });

    expect(
      await h.asA.mutation(fixture.undoKey, { key: "coach:r1:t1" }),
    ).toEqual({ ok: true, undone: 1 });
    expect(await mealOf(h, id)).toMatchObject({ name: "Chicken rice" });
    expect((await changesOf(h.t, id)).map((change) => change.op)).toEqual([
      "insert",
      "update",
      "update",
    ]);
  });

  it("tombstones an inserted document and keeps its id", async () => {
    const h = await setup();
    const result = await h.asA.mutation(fixture.writeWithKey, {
      key: "coach:r1:t1",
      table: "meals",
      fields: withoutOwner(ownedFixtures.meals({ userId: h.userAId })),
    });
    const id = result?.id as Id<"meals">;
    expect(
      await h.asA.mutation(fixture.undoKey, { key: "coach:r1:t1" }),
    ).toEqual({ ok: true, undone: 1 });
    expect((await mealOf(h, id))?.deletedAt).toBeDefined();
  });

  it("brings back a tombstoned document", async () => {
    const h = await setup();
    const id = await insertMeal(h);
    await h.asA.mutation(fixture.writeWithKey, {
      key: "coach:r1:t1",
      table: "meals",
      id,
      fields: { deletedAt: 1 },
    });
    await h.asA.mutation(fixture.undoKey, { key: "coach:r1:t1" });
    expect((await mealOf(h, id))?.deletedAt).toBeUndefined();
  });

  it("refuses when the document changed after the receipt and writes nothing", async () => {
    const h = await setup();
    const id = await insertMeal(h);
    await h.asA.mutation(fixture.writeWithKey, {
      key: "coach:r1:t1",
      table: "meals",
      id,
      fields: { name: "Pho" },
    });
    await h.asA.mutation(fixture.patch, {
      table: "meals",
      id,
      fields: { name: "Bun cha" },
    });
    const before = (await changesOf(h.t, id)).length;

    expect(
      await h.asA.mutation(fixture.undoKey, { key: "coach:r1:t1" }),
    ).toEqual({ ok: false, reason: "changed" });
    expect(await mealOf(h, id)).toMatchObject({ name: "Bun cha" });
    expect(await changesOf(h.t, id)).toHaveLength(before);
  });

  it("refuses legacy history rows", async () => {
    const h = await setup();
    const id = await insertMeal(h);
    const legacyId = await h.t.run((ctx) =>
      ctx.db.insert("writeChanges", {
        userId: h.userAId,
        createdAt: 1,
        source: "legacy",
        legacySource: "mcp",
        legacyId: "42",
        table: "meals",
        op: "update",
        docId: id,
        before: { name: "Old" },
        after: { name: "Chicken rice" },
      }),
    );
    expect(
      await h.asA.mutation(fixture.undoChangeIds, { ids: [legacyId] }),
    ).toEqual({
      ok: false,
      reason: "legacy",
    });
    expect(await mealOf(h, id)).toMatchObject({ name: "Chicken rice" });
  });

  it("refuses a hard delete and reports an empty receipt as nothing", async () => {
    const h = await setup();
    const id = await insertMeal(h);
    await h.asA.mutation(fixture.remove, { table: "meals", id });
    const [, deleted] = await changesOf(h.t, id);
    expect(
      await h.asA.mutation(fixture.undoChangeIds, { ids: [deleted._id] }),
    ).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(await h.asA.mutation(fixture.undoKey, { key: "missing" })).toEqual({
      ok: false,
      reason: "nothing",
    });
  });

  it("never undoes another user's changes", async () => {
    const h = await setup();
    const id = await insertMeal(h);
    await h.asA.mutation(fixture.patch, {
      table: "meals",
      id,
      fields: { name: "Pho" },
    });
    const [, update] = await changesOf(h.t, id);
    expect(
      await h.asB.mutation(fixture.undoChangeIds, { ids: [update._id] }),
    ).toEqual({
      ok: false,
      reason: "nothing",
    });
    expect(await mealOf(h, id)).toMatchObject({ name: "Pho" });
  });
});
