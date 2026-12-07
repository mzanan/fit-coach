import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  advanceFile,
  cachedFile,
  clearFiles,
  failProcessingFiles,
  finishFile,
  noteFileRetry,
  startFile,
  STALE_IMPORT_MS,
  touchFile,
} from "./importFiles";
import { ownedFixtures } from "./testing/tables.fixture";
import { setup, type Harness } from "./testing/harness.fixture";

async function newRun(h: Harness): Promise<Id<"importRuns">> {
  return await h.t.run((ctx) =>
    ctx.db.insert(
      "importRuns",
      ownedFixtures.importRuns({ userId: h.userAId }),
    ),
  );
}

describe("importFiles", () => {
  it("tracks one file per name through progress and finish", async () => {
    const h = await setup();
    const { t, asA, userAId } = h;
    const runId = await newRun(h);
    await t.run(async (ctx) => {
      await startFile(ctx, userAId, {
        name: "a.md",
        chunkTotal: 3,
        textHash: "h1",
        runId,
      });
      await advanceFile(ctx, userAId, "a.md", 2);
      await noteFileRetry(ctx, userAId, "a.md", "retrying");
    });
    expect((await asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      name: "a.md",
      status: "processing",
      chunkIndex: 2,
      chunkTotal: 3,
      error: "retrying",
    });
    await t.run(async (ctx) => {
      await advanceFile(ctx, userAId, "a.md", 5);
      await finishFile(ctx, userAId, "a.md", null);
    });
    expect((await asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      status: "done",
      chunkIndex: 3,
      error: null,
    });
    await t.run(async (ctx) => {
      expect((await cachedFile(ctx, userAId, "a.md", "h1"))?.runId).toBe(runId);
      expect(await cachedFile(ctx, userAId, "a.md", "h2")).toBeNull();
      await startFile(ctx, userAId, {
        name: "a.md",
        chunkTotal: 1,
        textHash: "h2",
        runId,
      });
    });
    expect(
      await t.run((ctx) => ctx.db.query("importFiles").collect()),
    ).toHaveLength(1);
    expect((await asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      status: "processing",
      chunkIndex: 0,
      chunkTotal: 1,
    });
  });

  it("fails processing files by name, touches only processing ones, and clears", async () => {
    const h = await setup();
    const { t, asA, userAId } = h;
    const runId = await newRun(h);
    const longAgo = Date.now() - STALE_IMPORT_MS - 60_000;
    await t.run(async (ctx) => {
      await ctx.db.insert("importFiles", {
        userId: userAId,
        chunkIndex: 1,
        chunkTotal: 1,
        createdAt: longAgo,
        startedAt: longAgo,
        updatedAt: longAgo,
        name: "done.md",
        status: "done",
      });
      await startFile(ctx, userAId, { name: "new.md", chunkTotal: 1, runId });
      await startFile(ctx, userAId, { name: "other.md", chunkTotal: 1, runId });
      await touchFile(ctx, userAId, "done.md");
      await failProcessingFiles(ctx, userAId, "stopped", ["new.md"]);
    });
    const files = await asA.query(api.importFiles.list, {});
    expect(files.find((file) => file.name === "done.md")).toMatchObject({
      status: "done",
      updatedAt: longAgo,
    });
    expect(files.find((file) => file.name === "new.md")).toMatchObject({
      status: "error",
      error: "stopped",
    });
    expect(files.find((file) => file.name === "other.md")?.status).toBe(
      "processing",
    );
    expect(await asA.query(api.importFiles.latestActivity, {})).toBeGreaterThan(
      longAgo,
    );
    await t.run((ctx) => clearFiles(ctx, userAId));
    expect(await asA.query(api.importFiles.list, {})).toEqual([]);
    expect(await asA.query(api.importFiles.latestActivity, {})).toBeNull();
  });

  it("rejects a retry note over the size limit", async () => {
    const h = await setup();
    const runId = await newRun(h);
    await expect(
      h.t.run(async (ctx) => {
        await startFile(ctx, h.userAId, { name: "a.md", chunkTotal: 1, runId });
        await noteFileRetry(ctx, h.userAId, "a.md", "x".repeat(257 * 1024));
      }),
    ).rejects.toThrow("Import note is");
  });
});
