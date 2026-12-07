import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import {
  AUDITED_TABLES,
  UNAUDITED_TABLES,
  type AuditedTable,
} from "./model/history";
import { ownedFixtures } from "./testing/tables.fixture";
import {
  changesOf,
  fixture,
  setup,
  withoutOwner,
  type Harness,
} from "./testing/harness.fixture";

async function insertAudited(h: Harness, table: AuditedTable): Promise<string> {
  const itemId = await h.asA.mutation(fixture.insert, {
    table: "catalogItems",
    fields: withoutOwner(ownedFixtures.catalogItems({ userId: h.userAId })),
  });
  const fields = withoutOwner(
    ownedFixtures[table]({
      userId: h.userAId,
      itemId: itemId as Id<"catalogItems">,
    }),
  );
  return await h.asA.mutation(fixture.insert, { table, fields });
}

describe("schema classification", () => {
  it("puts every table in exactly one of the audited or unaudited lists", () => {
    const listed = [...AUDITED_TABLES, ...UNAUDITED_TABLES].sort();
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed).toEqual(Object.keys(schema.tables).sort());
  });

  it("gives every audited table an owner and a tombstone field", () => {
    for (const table of AUDITED_TABLES) {
      const fields = Object.keys(schema.tables[table].validator.fields);
      expect(fields, table).toContain("userId");
      expect(fields, table).toContain("deletedAt");
    }
  });
});

describe("every write through the user wrappers emits exactly one change row", () => {
  it.each(AUDITED_TABLES)(
    "records insert, update, tombstone and delete on %s",
    async (table) => {
      const h = await setup();
      const id = await insertAudited(h, table);

      const inserted = await changesOf(h.t, id);
      expect(inserted).toHaveLength(1);
      expect(inserted[0]).toMatchObject({
        op: "insert",
        table,
        source: "app",
        userId: h.userAId,
      });
      expect(inserted[0].before).toBeUndefined();
      expect(inserted[0].after).toMatchObject({ userId: h.userAId });

      await h.asA.mutation(fixture.patch, {
        table,
        id,
        fields: { createdAt: 1 },
      });
      await h.asA.mutation(fixture.patch, {
        table,
        id,
        fields: { createdAt: 1 },
      });
      const updated = await changesOf(h.t, id);
      expect(updated).toHaveLength(2);
      expect(updated[1]).toMatchObject({
        op: "update",
        after: { createdAt: 1 },
      });
      expect(updated[1].before).not.toMatchObject({ createdAt: 1 });

      await h.asA.mutation(fixture.tombstone, { table, id });
      const tombstoned = await changesOf(h.t, id);
      expect(tombstoned).toHaveLength(3);
      expect(tombstoned[2].after).toHaveProperty("deletedAt");

      await h.asA.mutation(fixture.remove, { table, id });
      const deleted = await changesOf(h.t, id);
      expect(deleted).toHaveLength(4);
      expect(deleted[3]).toMatchObject({ op: "delete" });
      expect(deleted[3].after).toBeUndefined();
    },
  );

  it("records writes made through internalUserMutation", async () => {
    const h = await setup();
    const id = await h.asA.mutation(fixture.insertInternal, {
      table: "meals",
      fields: withoutOwner(ownedFixtures.meals({ userId: h.userAId })),
    });
    expect(await changesOf(h.t, id)).toHaveLength(1);
  });

  it("records nothing for unaudited tables", async () => {
    const h = await setup();
    await h.asA.mutation(fixture.insert, {
      table: "aiEvents",
      fields: withoutOwner(ownedFixtures.aiEvents({ userId: h.userAId })),
    });
    expect(await changesOf(h.t)).toHaveLength(0);
  });

  it("refuses a write on another user's document and rolls it back", async () => {
    const h = await setup();
    const id = await insertAudited(h, "meals");
    await expect(
      h.asB.mutation(fixture.patch, {
        table: "meals",
        id,
        fields: { name: "Stolen" },
      }),
    ).rejects.toThrow("Write outside the signed-in user's data");
    const meal = await h.t.run((ctx) => ctx.db.get("meals", id as Id<"meals">));
    expect(meal).toMatchObject({ name: "Chicken rice" });
    expect(await changesOf(h.t, id)).toHaveLength(1);
  });

  it("refuses a history row over the size limit", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(fixture.insert, {
        table: "memoryFiles",
        fields: {
          ...withoutOwner(ownedFixtures.memoryFiles({ userId: h.userAId })),
          content: "x".repeat(800 * 1024),
        },
      }),
    ).rejects.toThrow("History row for memoryFiles");
    expect(
      await h.t.run((ctx) => ctx.db.query("memoryFiles").collect()),
    ).toHaveLength(0);
  });
});
