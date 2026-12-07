import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";

describe("pendingItems.list", () => {
  it("orders open items by due day then newest, done items last by done day", async () => {
    const { t, asA, userAId } = await setup();
    await t.run(async (ctx) => {
      const item = (
        text: string,
        createdAt: number,
        extra: { dueOn?: string; doneOn?: string; deletedAt?: number } = {},
      ) =>
        ctx.db.insert("pendingItems", {
          userId: userAId,
          createdAt,
          updatedAt: createdAt,
          kind: "todo",
          text,
          ...extra,
        });
      await item("no due old", 1);
      await item("no due new", 2);
      await item("due later", 3, { dueOn: "2026-12-20" });
      await item("due soon", 4, { dueOn: "2026-12-10" });
      await item("done early", 5, { doneOn: "2026-12-01" });
      await item("done late", 6, { doneOn: "2026-12-03" });
      await item("deleted", 7, { deletedAt: 9 });
    });
    const open = await asA.query(api.pendingItems.list, {
      includeDone: false,
      limit: 50,
    });
    expect(open.map((item) => item.text)).toEqual([
      "due soon",
      "due later",
      "no due new",
      "no due old",
    ]);
    const all = await asA.query(api.pendingItems.list, {
      includeDone: true,
      limit: 50,
    });
    expect(all.map((item) => item.text)).toEqual([
      "due soon",
      "due later",
      "no due new",
      "no due old",
      "done late",
      "done early",
    ]);
    expect(
      await asA.query(api.pendingItems.list, { includeDone: true, limit: 1 }),
    ).toHaveLength(1);
  });
});
