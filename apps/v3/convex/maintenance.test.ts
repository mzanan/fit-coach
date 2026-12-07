import { afterEach, describe, expect, it, vi } from "vitest";
import { WRITE_HISTORY_DAYS } from "@/lib/constants";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { AI_EVENT_RETENTION_MS } from "./model/aiEvents";
import { DAY_MS, HISTORY_PRUNE_BATCH } from "./model/maintenance";
import { setup, type Harness } from "./testing/harness.fixture";

afterEach(() => {
  vi.useRealTimers();
});

async function seedChange(h: Harness, userId: Id<"users">, createdAt: number) {
  await h.t.run((ctx) =>
    ctx.db.insert("writeChanges", {
      userId,
      createdAt,
      source: "app",
      table: "meals",
      op: "insert",
      docId: "doc",
    }),
  );
}

async function countOf(
  h: Harness,
  table: "writeChanges" | "aiEvents",
  userId: Id<"users">,
) {
  const rows = await h.t.run((ctx) => ctx.db.query(table).collect());
  return rows.filter((row) => row.userId === userId).length;
}

describe("daily maintenance", () => {
  it("prunes old history and AI events of every user, keeping recent rows", async () => {
    vi.useFakeTimers();
    const h = await setup();
    const now = Date.now();
    const old = now - (WRITE_HISTORY_DAYS + 1) * DAY_MS;
    for (const userId of [h.userAId, h.userBId]) {
      await seedChange(h, userId, old);
      await seedChange(h, userId, now);
      await h.t.run((ctx) =>
        ctx.db.insert("aiEvents", {
          userId,
          createdAt: now - AI_EVENT_RETENTION_MS - DAY_MS,
          kind: "provider_error",
        }),
      );
    }
    const beforeA = await countOf(h, "writeChanges", h.userAId);

    await h.t.mutation(internal.maintenance.runAll, {});
    await h.t.finishAllScheduledFunctions(vi.runAllTimers);

    for (const userId of [h.userAId, h.userBId]) {
      expect(await countOf(h, "aiEvents", userId)).toBe(0);
    }
    expect(await countOf(h, "writeChanges", h.userAId)).toBe(beforeA - 1);
  });

  it("keeps pruning in batches until the old history is gone", async () => {
    vi.useFakeTimers();
    const h = await setup();
    const old = Date.now() - (WRITE_HISTORY_DAYS + 1) * DAY_MS;
    for (let i = 0; i < HISTORY_PRUNE_BATCH + 3; i++) {
      await seedChange(h, h.userAId, old);
    }
    const first = await h.t.mutation(internal.maintenance.maintainUser, {
      userId: h.userAId,
    });
    expect(first.history).toBe(HISTORY_PRUNE_BATCH);
    await h.t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await h.t.run((ctx) => ctx.db.query("writeChanges").collect());
    expect(left.filter((row) => row.createdAt === old)).toHaveLength(0);
  });
});
