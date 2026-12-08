import { describe, expect, it } from "vitest";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { getOwned, type OwnedTable } from "./model/ownership";
import { ownedFixtures } from "./testing/tables.fixture";
import { setup, type Harness } from "./testing/harness.fixture";

const OWNED_TABLES = Object.keys(ownedFixtures) as OwnedTable[];

interface LooseRun {
  insert(table: string, value: Record<string, unknown>): Promise<string>;
  query(table: string): {
    withIndex(
      index: string,
      range: (q: { eq(field: string, value: unknown): unknown }) => unknown,
    ): {
      collect(): Promise<{ _id: string; userId: string }[]>;
    };
  };
}

function ownerIndexOf(table: OwnedTable): string {
  const index = schema.tables[table][" indexes"]().find(
    (candidate) => candidate.fields[0] === "userId",
  );
  if (!index) throw new Error(`${table} has no index that starts with userId`);
  return index.indexDescriptor;
}

async function insertFor(
  h: Harness,
  table: OwnedTable,
  userId: Id<"users">,
): Promise<string> {
  return await h.t.run(async (ctx) => {
    const db = ctx.db as unknown as LooseRun;
    const itemId =
      table === "catalogAliases"
        ? ((await db.insert(
            "catalogItems",
            ownedFixtures.catalogItems({ userId }),
          )) as Id<"catalogItems">)
        : undefined;
    const runId =
      table === "importChunks"
        ? ((await db.insert(
            "importRuns",
            ownedFixtures.importRuns({ userId }),
          )) as Id<"importRuns">)
        : undefined;
    const storageId =
      table === "uploads"
        ? await ctx.storage.store(new Blob(["upload"]))
        : undefined;
    const needsJob = table === "coachLive" || table === "coachCalls";
    const needsTurn = table === "coachJobs" || needsJob;
    const turnId = needsTurn
      ? ((await db.insert(
          "coachTurns",
          ownedFixtures.coachTurns({ userId }),
        )) as Id<"coachTurns">)
      : undefined;
    const jobId = needsJob
        ? ((await db.insert(
            "coachJobs",
            ownedFixtures.coachJobs({ userId, turnId }),
          )) as Id<"coachJobs">)
        : undefined;
    return await db.insert(
      table,
      ownedFixtures[table]({
        userId,
        itemId,
        runId,
        storageId,
        turnId,
        jobId,
      }),
    );
  });
}

describe("two users never see each other's rows", () => {
  it("covers every table that has a userId field", () => {
    const withOwner = Object.entries(schema.tables)
      .filter(([, table]) => "userId" in table.validator.fields)
      .map(([name]) => name)
      .sort();
    expect([...OWNED_TABLES].sort()).toEqual(withOwner);
  });

  it.each(OWNED_TABLES)(
    "keeps %s rows scoped to their owner",
    async (table) => {
      const h = await setup();
      const rowA = await insertFor(h, table, h.userAId);
      const rowB = await insertFor(h, table, h.userBId);
      const index = ownerIndexOf(table);

      await h.t.run(async (ctx) => {
        expect(
          await getOwned(ctx, rowA as Id<OwnedTable>, h.userBId),
        ).toBeNull();
        expect(
          await getOwned(ctx, rowA as Id<OwnedTable>, h.userAId),
        ).toMatchObject({ _id: rowA });
        const db = ctx.db as unknown as LooseRun;
        const seenByB = await db
          .query(table)
          .withIndex(index, (q) => q.eq("userId", h.userBId))
          .collect();
        const idsSeenByB = seenByB.map((row) => row._id);
        expect(idsSeenByB).toContain(rowB);
        expect(idsSeenByB).not.toContain(rowA);
        expect(seenByB.every((row) => row.userId === h.userBId)).toBe(true);
      });
    },
  );
});
