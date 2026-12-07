import { APICallError } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { extractChunk } from "@/lib/ai/mdChunkExtract";
import type { MdExtraction } from "@/lib/ai/mdExtraction";
import { IMPORT_CANCELLED } from "@/lib/mdImportStatus";
import {
  IMPORT_ALREADY_RUNNING,
  IMPORT_MAX_BYTES,
  IMPORT_TOO_LARGE,
} from "@/lib/constants";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { STALE_IMPORT_MS } from "./importFiles";
import { STALE_RUN_REASON } from "./mdImportStore";
import { ownedFixtures } from "./testing/tables.fixture";
import { setup, type Harness } from "./testing/harness.fixture";

vi.mock("./model/modelRef", () => ({
  loadModelRef: vi.fn(async () => ({
    provider: "groq",
    model: "openai/gpt-oss-20b",
    apiKey: "test-key",
    reasoningEffort: "low",
  })),
}));

vi.mock("@/lib/ai/mdChunkExtract", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/mdChunkExtract")>()),
  extractChunk: vi.fn(),
}));

const extract = vi.mocked(extractChunk);

const MODEL = "groq/openai/gpt-oss-20b";

function section(day: number, size = 6000): string {
  return `# 2026-01-${String(day).padStart(2, "0")}\n${"x".repeat(size)}\n`;
}

function logOf(parts: number): string {
  return Array.from({ length: parts }, (_, index) => section(index + 1)).join(
    "",
  );
}

function partFor(index: number): MdExtraction {
  return {
    days: [
      {
        day: `2026-01-${String(index + 1).padStart(2, "0")}`,
        meals: [
          {
            category: "lunch",
            name: `Meal ${index + 1}`,
            protein_g: 30,
            fat_g: 10,
            carbs_g: 50,
          },
        ],
      },
    ],
    catalog_items: [],
    rules: [],
    body_scans: [],
    warnings: [],
  };
}

async function withCredential(h: Harness): Promise<void> {
  await h.t.run((ctx) =>
    ctx.db.insert(
      "aiCredentials",
      ownedFixtures.aiCredentials({ userId: h.userAId }),
    ),
  );
}

async function upload(h: Harness, text: string): Promise<Id<"_storage">> {
  return await h.t.run((ctx) => ctx.storage.store(new Blob([text])));
}

async function startRun(
  h: Harness,
  files: { name: string; text: string }[],
): Promise<Id<"importRuns">> {
  const uploaded = [];
  for (const file of files) {
    uploaded.push({ name: file.name, storageId: await upload(h, file.text) });
  }
  const result = await h.asA.mutation(api.mdImport.start, { files: uploaded });
  if ("error" in result) throw new Error(result.error);
  return result.runId;
}

async function finishAll(h: Harness): Promise<void> {
  await h.t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function stepScheduled(h: Harness): Promise<void> {
  await vi.advanceTimersByTimeAsync(5);
  await h.t.finishInProgressScheduledFunctions();
}

async function chunkRows(h: Harness, runId: Id<"importRuns">) {
  return await h.t.run(async (ctx) =>
    (await ctx.db.query("importChunks").collect()).filter(
      (row) => row.runId === runId,
    ),
  );
}

async function storedFiles(h: Harness) {
  return await h.t.run((ctx) => ctx.db.system.query("_storage").collect());
}

describe("markdown import on Convex", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    extract.mockReset();
    extract.mockImplementation(async (_ref, _text, index) => partFor(index));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("chunks a file, extracts every part and merges the result", async () => {
    extract.mockImplementation(async (_ref, _text, index) => {
      if (index === 1) throw new z.ZodError([]);
      return partFor(index);
    });
    const h = await setup();
    await withCredential(h);
    const runId = await startRun(h, [{ name: "a.md", text: logOf(3) }]);
    await finishAll(h);

    expect(extract).toHaveBeenCalledTimes(3);
    expect(extract.mock.calls.map((call) => [call[2], call[3]])).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
    expect(await h.asA.query(api.mdImport.current, {})).toEqual({
      runId,
      status: "done",
      error: null,
      files: [{ name: "a.md", status: "done" }],
    });
    expect((await h.asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      name: "a.md",
      status: "done",
      chunkIndex: 3,
      chunkTotal: 3,
      error: null,
    });
    const extraction = await h.asA.query(api.mdImport.extraction, { runId });
    expect(extraction?.days.map((day) => day.day)).toEqual([
      "2026-01-01",
      "2026-01-03",
    ]);
    expect(extraction?.warnings).toEqual([
      "a.md: Part 2 could not be parsed and was skipped.",
    ]);
    expect(await h.asA.query(api.mdImport.saved, {})).toEqual(extraction);
    expect(await storedFiles(h)).toEqual([]);
    expect(
      (await chunkRows(h, runId)).every((row) => row.text === undefined),
    ).toBe(true);
  });

  it("reuses saved parts and saved files without calling the model", async () => {
    const h = await setup();
    await withCredential(h);
    const text = logOf(2);
    const first = await startRun(h, [{ name: "a.md", text }]);
    await finishAll(h);
    expect(extract).toHaveBeenCalledTimes(2);
    await h.asA.mutation(api.mdImport.forget, { runId: first });

    const second = await startRun(h, [{ name: "b.md", text }]);
    await finishAll(h);
    expect(extract).toHaveBeenCalledTimes(2);
    expect(
      (await h.asA.query(api.mdImport.extraction, { runId: second }))?.days,
    ).toHaveLength(2);
    expect(
      (await h.asA.query(api.importFiles.list, {})).find(
        (file) => file.name === "b.md",
      ),
    ).toMatchObject({ status: "done", chunkIndex: 2, chunkTotal: 2 });
    await h.asA.mutation(api.mdImport.forget, { runId: second });

    const third = await startRun(h, [{ name: "a.md", text }]);
    await finishAll(h);
    expect(extract).toHaveBeenCalledTimes(2);
    const run = await h.t.run((ctx) => ctx.db.get("importRuns", third));
    expect(run?.files).toEqual([
      { name: "a.md", status: "done", cached: true },
    ]);
    expect(
      (await h.asA.query(api.mdImport.extraction, { runId: third }))?.days,
    ).toHaveLength(2);
  });

  it("keeps at most six parts running per file", async () => {
    const h = await setup();
    await withCredential(h);
    const runId = await startRun(h, [{ name: "a.md", text: logOf(8) }]);
    await stepScheduled(h);

    const rows = await chunkRows(h, runId);
    expect(rows).toHaveLength(8);
    expect(rows.filter((row) => row.status === "running")).toHaveLength(6);
    expect(rows.filter((row) => row.status === "pending")).toHaveLength(2);

    await finishAll(h);
    expect(extract).toHaveBeenCalledTimes(8);
    expect(
      (await chunkRows(h, runId)).every((row) => row.status === "done"),
    ).toBe(true);
  });

  it("retries a part with backoff, then with Retry-After", async () => {
    const calls: number[] = [];
    extract.mockImplementation(async (_ref, _text, index) => {
      calls.push(Date.now());
      if (calls.length === 1) throw new TypeError("fetch failed");
      if (calls.length === 2) {
        throw new APICallError({
          message: "Too many requests",
          url: "https://api.test",
          requestBodyValues: {},
          statusCode: 429,
          responseHeaders: { "retry-after": "30" },
        });
      }
      return partFor(index);
    });
    const h = await setup();
    await withCredential(h);
    const runId = await startRun(h, [{ name: "a.md", text: section(1) }]);
    await stepScheduled(h);
    await stepScheduled(h);

    expect(calls).toHaveLength(1);
    const [waiting] = await chunkRows(h, runId);
    expect(waiting).toMatchObject({ status: "retrying", attempts: 1 });
    expect((await h.asA.query(api.importFiles.list, {}))[0].error).toBe(
      `Could not reach ${MODEL}. Retry 2 in 10s`,
    );

    await finishAll(h);
    expect(calls).toHaveLength(3);
    expect(calls[1] - calls[0]).toBeGreaterThanOrEqual(10_000);
    expect(calls[2] - calls[1]).toBeGreaterThanOrEqual(30_000);
    const [done] = await chunkRows(h, runId);
    expect(done).toMatchObject({ status: "done", attempts: 3 });
    expect((await h.asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      status: "done",
      error: null,
    });
  });

  it("stops the file after six retries", async () => {
    extract.mockImplementation(async () => {
      throw new TypeError("fetch failed");
    });
    const h = await setup();
    await withCredential(h);
    const runId = await startRun(h, [{ name: "a.md", text: section(1) }]);
    await finishAll(h);

    expect(extract).toHaveBeenCalledTimes(7);
    expect((await h.asA.query(api.importFiles.list, {}))[0]).toMatchObject({
      status: "error",
      error: `Could not reach ${MODEL}`,
    });
    expect(
      (await h.asA.query(api.mdImport.extraction, { runId }))?.warnings,
    ).toEqual([`a.md: stopped after 0 of 1 parts: Could not reach ${MODEL}`]);
    expect(await h.asA.query(api.mdImport.saved, {})).toBeNull();
  });

  it("cancel stops chunk work before the model is called", async () => {
    const h = await setup();
    await withCredential(h);
    const runId = await startRun(h, [
      { name: "a.md", text: logOf(8) },
      { name: "b.md", text: logOf(2) },
    ]);
    await stepScheduled(h);
    expect(
      (await chunkRows(h, runId)).filter((row) => row.status === "running")
        .length,
    ).toBeGreaterThan(0);

    expect(await h.asA.mutation(api.mdImport.cancel, { runId })).toBe(true);
    await finishAll(h);

    expect(extract).not.toHaveBeenCalled();
    expect(
      (await chunkRows(h, runId)).every((row) => row.status === "cancelled"),
    ).toBe(true);
    expect(await h.asA.query(api.mdImport.current, {})).toMatchObject({
      status: "cancelled",
      files: [
        { name: "a.md", status: "cancelled" },
        { name: "b.md", status: "cancelled" },
      ],
    });
    expect(
      (await h.asA.query(api.importFiles.list, {})).map((file) => file.error),
    ).toEqual([IMPORT_CANCELLED, IMPORT_CANCELLED]);
    expect(await h.asA.query(api.mdImport.extraction, { runId })).toBeNull();
  });

  it("cancels files that have not started and forgets the run", async () => {
    const h = await setup();
    await withCredential(h);
    const runId = await startRun(h, [{ name: "a.md", text: section(1) }]);
    expect(await h.asA.mutation(api.mdImport.forget, { runId })).toBe(true);
    await finishAll(h);

    expect(extract).not.toHaveBeenCalled();
    expect(await h.asA.query(api.mdImport.current, {})).toBeNull();
    expect(await storedFiles(h)).toEqual([]);
    const run = await h.t.run((ctx) => ctx.db.get("importRuns", runId));
    expect(run).toMatchObject({ status: "cancelled", dismissed: true });
  });

  it("refuses a second active run and drops its uploads", async () => {
    const h = await setup();
    await withCredential(h);
    await startRun(h, [{ name: "a.md", text: section(1) }]);
    const storageId = await upload(h, section(2));
    expect(
      await h.asA.mutation(api.mdImport.start, {
        files: [{ name: "b.md", storageId }],
      }),
    ).toEqual({ error: IMPORT_ALREADY_RUNNING });
    expect((await storedFiles(h)).map((file) => file._id)).not.toContain(
      storageId,
    );
  });

  it("lets a new run replace one that went stale", async () => {
    const h = await setup();
    await withCredential(h);
    const stale = await startRun(h, [{ name: "a.md", text: section(1) }]);
    const longAgo = Date.now() - STALE_IMPORT_MS - 1000;
    await h.t.run((ctx) =>
      ctx.db.patch("importRuns", stale, { updatedAt: longAgo }),
    );
    expect(await h.asA.query(api.mdImport.current, {})).toMatchObject({
      status: "error",
      error: STALE_RUN_REASON,
    });

    const fresh = await startRun(h, [{ name: "b.md", text: section(2) }]);
    const old = await h.t.run((ctx) => ctx.db.get("importRuns", stale));
    expect(old).toMatchObject({
      status: "error",
      error: STALE_RUN_REASON,
      dismissed: true,
    });
    expect((await h.asA.query(api.mdImport.current, {}))?.runId).toBe(fresh);
  });

  it("refuses uploads over the size limit", async () => {
    const h = await setup();
    await withCredential(h);
    const storageId = await upload(h, "x".repeat(IMPORT_MAX_BYTES + 1));
    expect(
      await h.asA.mutation(api.mdImport.start, {
        files: [{ name: "big.md", storageId }],
      }),
    ).toEqual({ error: IMPORT_TOO_LARGE });
    expect(await storedFiles(h)).toEqual([]);
  });

  it("refuses without an AI credential", async () => {
    const h = await setup();
    const storageId = await upload(h, section(1));
    expect(
      await h.asA.mutation(api.mdImport.start, {
        files: [{ name: "a.md", storageId }],
      }),
    ).toEqual({
      error: "Add your AI provider key in Settings > AI; MD import needs AI",
    });
  });

  it("refuses two files with the same name", async () => {
    const h = await setup();
    await withCredential(h);
    const first = await upload(h, section(1));
    const second = await upload(h, section(2));
    const result = await h.asA.mutation(api.mdImport.start, {
      files: [
        { name: "a.md", storageId: first },
        { name: "a.md", storageId: second },
      ],
    });
    expect(result).toEqual({
      error: "Two files share the same name. Rename one and try again.",
    });
    expect(await storedFiles(h)).toEqual([]);
  });

  it("clear removes runs, parts, files and uploads", async () => {
    const h = await setup();
    await withCredential(h);
    await startRun(h, [{ name: "a.md", text: section(1) }]);
    await finishAll(h);
    await startRun(h, [{ name: "b.md", text: section(2) }]);

    await h.asA.mutation(api.mdImport.clear, {});
    await finishAll(h);

    const left = await h.t.run(async (ctx) => ({
      runs: await ctx.db.query("importRuns").collect(),
      chunks: await ctx.db.query("importChunks").collect(),
      files: await ctx.db.query("importFiles").collect(),
    }));
    expect(left).toEqual({ runs: [], chunks: [], files: [] });
    expect(await storedFiles(h)).toEqual([]);
  });
  it("refuses another user's upload and keeps it", async () => {
    const h = await setup();
    const storageId = await h.t.run((ctx) =>
      ctx.storage.store(new Blob(["# 2026-01-01 private log"])),
    );
    await h.t.run((ctx) =>
      ctx.db.insert("uploads", { userId: h.userBId, storageId }),
    );
    const own = await upload(h, section(1));
    expect(
      await h.asA.mutation(api.mdImport.start, {
        files: [
          { name: "mine.md", storageId: own },
          { name: "log.md", storageId },
        ],
      }),
    ).toEqual({ error: "The upload of log.md was not found. Try again." });
    expect((await storedFiles(h)).map((file) => file._id)).toEqual([storageId]);
  });
});
