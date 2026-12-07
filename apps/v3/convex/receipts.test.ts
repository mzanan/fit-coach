import { describe, expect, it } from "vitest";
import { receiptsWithKeyPrefix } from "./model/receipts";
import { ownedFixtures } from "./testing/tables.fixture";
import {
  changesOf,
  fixture,
  setup,
  withoutOwner,
  type Harness,
} from "./testing/harness.fixture";

function mealFields(h: Harness) {
  return withoutOwner(ownedFixtures.meals({ userId: h.userAId }));
}

async function countOf(h: Harness, table: "meals" | "writeReceipts") {
  return (await h.t.run((ctx) => ctx.db.query(table).collect())).length;
}

describe("withReceipt claims, writes and stores the receipt in one mutation", () => {
  it("writes once and replays the stored receipt for the same key and input", async () => {
    const h = await setup();
    const args = {
      key: "coach:run1:call1",
      table: "meals",
      fields: mealFields(h),
    };
    const first = await h.asA.mutation(fixture.writeWithKey, args);
    const second = await h.asA.mutation(fixture.writeWithKey, args);

    expect(first).toMatchObject({ logged: true });
    expect(second).toEqual(first);
    expect(await countOf(h, "meals")).toBe(1);
    expect(await countOf(h, "writeReceipts")).toBe(1);
    const changes = await changesOf(h.t);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ source: "coach" });
    expect(changes[0].receiptId).toBeDefined();
  });

  it("refuses the same key with a different input", async () => {
    const h = await setup();
    await h.asA.mutation(fixture.writeWithKey, {
      key: "k1",
      table: "meals",
      fields: mealFields(h),
    });
    await expect(
      h.asA.mutation(fixture.writeWithKey, {
        key: "k1",
        table: "meals",
        fields: { ...mealFields(h), name: "Other" },
      }),
    ).rejects.toThrow("already used for a different write");
    expect(await countOf(h, "meals")).toBe(1);
  });

  it("keeps keys per user", async () => {
    const h = await setup();
    await h.asA.mutation(fixture.writeWithKey, {
      key: "k1",
      table: "meals",
      fields: mealFields(h),
    });
    await h.asB.mutation(fixture.writeWithKey, {
      key: "k1",
      table: "meals",
      fields: mealFields(h),
    });
    expect(await countOf(h, "meals")).toBe(2);
  });

  it("releases the key when the write reports a failure and changed nothing", async () => {
    const h = await setup();
    const result = await h.asA.mutation(fixture.writeWithKey, {
      key: "k1",
      table: "meals",
      fields: mealFields(h),
      noWrite: true,
    });
    expect(result).toEqual({ logged: false });
    expect(await countOf(h, "writeReceipts")).toBe(0);
  });

  it("persists nothing when the write throws", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(fixture.writeWithKey, {
        key: "k1",
        table: "meals",
        fields: mealFields(h),
        fail: true,
      }),
    ).rejects.toThrow("write failed");
    expect(await countOf(h, "meals")).toBe(0);
    expect(await countOf(h, "writeReceipts")).toBe(0);
    expect(await changesOf(h.t)).toHaveLength(0);
  });

  it("rejects an input over the size limit", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(fixture.writeWithKey, {
        key: "k1",
        table: "meals",
        fields: { ...mealFields(h), name: "x".repeat(300 * 1024) },
      }),
    ).rejects.toThrow("Write input is");
    expect(await countOf(h, "writeReceipts")).toBe(0);
  });

  it("lists the receipts of one coach run by key prefix", async () => {
    const h = await setup();
    for (const key of [
      "coach:run1:a",
      "coach:run1:b",
      "coach:run10:a",
      "undo:run1",
    ]) {
      await h.asA.mutation(fixture.writeWithKey, {
        key,
        table: "meals",
        fields: mealFields(h),
      });
    }
    const keys = await h.t.run(async (ctx) =>
      (await receiptsWithKeyPrefix(ctx, h.userAId, "coach:run1:")).map(
        (receipt) => receipt.key,
      ),
    );
    expect(keys).toEqual(["coach:run1:a", "coach:run1:b"]);
  });
});
