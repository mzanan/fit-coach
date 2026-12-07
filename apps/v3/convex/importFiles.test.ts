import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { STALE_IMPORT_MS } from "./importFiles";
import { setup } from "./testing/harness.fixture";

describe("importFiles", () => {
  it("tracks one file per name through progress and finish", async () => {
    const { t, asA } = await setup();
    await asA.mutation(api.importFiles.start, {
      name: "a.md",
      chunkTotal: 3,
      textHash: "h1",
    });
    await asA.mutation(api.importFiles.progress, {
      name: "a.md",
      chunkIndex: 2,
    });
    await asA.mutation(api.importFiles.noteRetry, {
      name: "a.md",
      note: "retrying",
    });
    expect((await asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      name: "a.md",
      status: "processing",
      chunkIndex: 2,
      chunkTotal: 3,
      error: "retrying",
    });
    await asA.mutation(api.importFiles.finish, {
      name: "a.md",
      error: null,
      result: '{"meals":[]}',
    });
    expect(
      await asA.query(api.importFiles.cached, { name: "a.md", textHash: "h1" }),
    ).toBe('{"meals":[]}');
    expect(
      await asA.query(api.importFiles.cached, { name: "a.md", textHash: "h2" }),
    ).toBeNull();
    expect(await asA.query(api.importFiles.savedResults, {})).toEqual([
      '{"meals":[]}',
    ]);
    await asA.mutation(api.importFiles.start, {
      name: "a.md",
      chunkTotal: 1,
      textHash: "h2",
    });
    expect(
      await t.run((ctx) => ctx.db.query("importFiles").collect()),
    ).toHaveLength(1);
    expect(await asA.query(api.importFiles.savedResults, {})).toEqual([]);
  });

  it("fails processing and stale files, touches only processing ones, and clears", async () => {
    const { t, asA, userAId } = await setup();
    const longAgo = Date.now() - STALE_IMPORT_MS - 60_000;
    await t.run(async (ctx) => {
      const row = {
        userId: userAId,
        chunkIndex: 0,
        chunkTotal: 1,
        createdAt: longAgo,
        startedAt: longAgo,
        updatedAt: longAgo,
      };
      await ctx.db.insert("importFiles", {
        ...row,
        name: "old.md",
        status: "processing",
      });
      await ctx.db.insert("importFiles", {
        ...row,
        name: "done.md",
        status: "done",
      });
    });
    await asA.mutation(api.importFiles.start, {
      name: "new.md",
      chunkTotal: 1,
      textHash: "h",
    });
    await asA.mutation(api.importFiles.touch, { name: "done.md" });
    await asA.mutation(api.importFiles.failStale, { reason: "stale" });
    const afterStale = await asA.query(api.importFiles.list, {});
    expect(afterStale.find((file) => file.name === "old.md")).toMatchObject({
      status: "error",
      error: "stale",
    });
    expect(afterStale.find((file) => file.name === "new.md")?.status).toBe(
      "processing",
    );
    expect(afterStale.find((file) => file.name === "done.md")).toMatchObject({
      status: "done",
      updatedAt: longAgo,
    });
    expect(await asA.query(api.importFiles.latestActivity, {})).toBeGreaterThan(
      longAgo,
    );

    await asA.mutation(api.importFiles.failProcessing, { reason: "cancelled" });
    expect(
      (await asA.query(api.importFiles.list, {})).find(
        (file) => file.name === "new.md",
      ),
    ).toMatchObject({
      status: "error",
      error: "cancelled",
    });
    await asA.mutation(api.importFiles.clear, {});
    expect(await asA.query(api.importFiles.list, {})).toEqual([]);
    expect(await asA.query(api.importFiles.latestActivity, {})).toBeNull();
  });

  it("rejects a result over the size limit", async () => {
    const { asA } = await setup();
    await asA.mutation(api.importFiles.start, {
      name: "a.md",
      chunkTotal: 1,
      textHash: "h",
    });
    await expect(
      asA.mutation(api.importFiles.finish, {
        name: "a.md",
        error: null,
        result: "x".repeat(901 * 1024),
      }),
    ).rejects.toThrow("Import result is");
  });
});
