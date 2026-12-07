import { mergeExtractions, type MdExtraction } from "@/lib/ai/mdExtraction";
import { skippedPart } from "@/lib/ai/mdChunkExtract";
import {
  fileExtraction,
  mergedOrNull,
  parseStoredExtraction,
} from "@/lib/ai/mdImportMerge";
import { CHUNK_CONCURRENCY } from "@/lib/ai/mdImportRetry";
import {
  IMPORT_CANCELLED,
  type ImportRunFileState,
} from "@/lib/mdImportStatus";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  advanceFile,
  cachedFile,
  finishFile,
  latestFileActivity,
  noteFileRetry,
  startFile,
  STALE_IMPORT_MS,
  userFiles,
} from "./importFiles";
import { JSON_FIELD_MAX_BYTES } from "./model/jsonSize";

export const STALE_RUN_REASON =
  "No activity from the model for over 10 minutes, so this was marked as failed. Start it again.";

const CANCEL_BATCH = 100;

type ReadCtx = Pick<QueryCtx, "db">;
type WriteCtx = Pick<MutationCtx, "db" | "scheduler" | "storage">;
type RunFile = Doc<"importRuns">["files"][number];
type ChunkStatus = Doc<"importChunks">["status"];

export type ChunkOutcome =
  | { status: "done"; result: string }
  | { status: "skipped"; warning: string }
  | { status: "failed"; error: string }
  | { status: "cancelled" };

export interface ImportRunView {
  runId: Id<"importRuns">;
  status: Doc<"importRuns">["status"];
  error: string | null;
  files: { name: string; status: ImportRunFileState }[];
}

const TERMINAL: ReadonlySet<ImportRunFileState> = new Set([
  "done",
  "error",
  "cancelled",
]);

const ACTIVE: ReadonlySet<ChunkStatus> = new Set(["running", "retrying"]);

const encoder = new TextEncoder();

function fitsField(text: string): boolean {
  return encoder.encode(text).length <= JSON_FIELD_MAX_BYTES;
}

function cleanFile(file: RunFile): RunFile {
  return Object.fromEntries(
    Object.entries(file).filter(([, value]) => value !== undefined),
  ) as RunFile;
}

export function runFileOf(
  run: Doc<"importRuns">,
  name: string,
): RunFile | null {
  return run.files.find((file) => file.name === name) ?? null;
}

export function isTerminal(status: ImportRunFileState): boolean {
  return TERMINAL.has(status);
}

export function isActiveChunk(status: ChunkStatus): boolean {
  return ACTIVE.has(status);
}

export async function userRuns(
  ctx: ReadCtx,
  userId: Id<"users">,
): Promise<Doc<"importRuns">[]> {
  return await ctx.db
    .query("importRuns")
    .withIndex("by_user_created", (q) => q.eq("userId", userId))
    .order("desc")
    .collect();
}

export async function isStale(
  ctx: ReadCtx,
  run: Doc<"importRuns">,
  now: number,
): Promise<boolean> {
  if (run.status !== "running") return false;
  const activity = Math.max(
    run.updatedAt,
    (await latestFileActivity(ctx, run.userId, run._id)) ?? 0,
  );
  return now - activity > STALE_IMPORT_MS;
}

async function patchRunFile(
  ctx: WriteCtx,
  runId: Id<"importRuns">,
  name: string,
  patch: Partial<RunFile>,
): Promise<void> {
  const run = await ctx.db.get("importRuns", runId);
  if (!run) return;
  const files = run.files.map((file) =>
    cleanFile(file.name === name ? { ...file, ...patch } : file),
  );
  const finished =
    run.status === "running" && files.every((file) => isTerminal(file.status));
  await ctx.db.patch("importRuns", runId, {
    files,
    updatedAt: Date.now(),
    ...(finished
      ? { status: run.cancelled ? ("cancelled" as const) : ("done" as const) }
      : {}),
  });
}

async function dropSource(
  ctx: WriteCtx,
  runId: Id<"importRuns">,
  file: RunFile,
): Promise<void> {
  if (!file.storageId) return;
  if (await ctx.db.system.get("_storage", file.storageId)) {
    await ctx.storage.delete(file.storageId);
  }
  await patchRunFile(ctx, runId, file.name, { storageId: undefined });
}

function chunksWith(
  ctx: ReadCtx,
  runId: Id<"importRuns">,
  fileName: string,
  status: ChunkStatus,
) {
  return ctx.db
    .query("importChunks")
    .withIndex("by_run_file_status", (q) =>
      q.eq("runId", runId).eq("fileName", fileName).eq("status", status),
    );
}

async function finalizeFile(
  ctx: WriteCtx,
  run: Doc<"importRuns">,
  file: RunFile,
): Promise<void> {
  const status: ImportRunFileState =
    file.error !== undefined ? "error" : run.cancelled ? "cancelled" : "done";
  const error =
    status === "error"
      ? (file.error ?? null)
      : status === "cancelled"
        ? IMPORT_CANCELLED
        : null;
  await finishFile(ctx, run.userId, file.name, error);
  await patchRunFile(ctx, run._id, file.name, { status });
}

async function cancelQueued(
  ctx: WriteCtx,
  runId: Id<"importRuns">,
  fileName: string,
  statuses: ChunkStatus[],
): Promise<boolean> {
  const now = Date.now();
  let more = false;
  for (const status of statuses) {
    const rows = await chunksWith(ctx, runId, fileName, status).take(
      CANCEL_BATCH + 1,
    );
    more ||= rows.length > CANCEL_BATCH;
    for (const row of rows.slice(0, CANCEL_BATCH)) {
      await ctx.db.patch("importChunks", row._id, {
        status: "cancelled",
        text: undefined,
        updatedAt: now,
      });
    }
  }
  return more;
}

export async function pumpFile(
  ctx: WriteCtx,
  runId: Id<"importRuns">,
  fileName: string,
): Promise<void> {
  const run = await ctx.db.get("importRuns", runId);
  if (!run) return;
  const file = runFileOf(run, fileName);
  if (!file || file.status !== "processing") return;

  if (run.cancelled || file.error !== undefined) {
    if (await cancelQueued(ctx, runId, fileName, ["pending", "retrying"])) {
      await ctx.scheduler.runAfter(0, internal.mdImportWorker.pump, {
        runId,
        fileName,
      });
      return;
    }
    if (await chunksWith(ctx, runId, fileName, "running").first()) return;
    await finalizeFile(ctx, run, file);
    return;
  }

  const running = await chunksWith(ctx, runId, fileName, "running").take(
    CHUNK_CONCURRENCY,
  );
  const retrying = await chunksWith(ctx, runId, fileName, "retrying").take(
    CHUNK_CONCURRENCY,
  );
  const active = running.length + retrying.length;
  const slots = CHUNK_CONCURRENCY - active;
  const next =
    slots > 0
      ? await chunksWith(ctx, runId, fileName, "pending").take(slots)
      : [];
  const now = Date.now();
  for (const row of next) {
    await ctx.db.patch("importChunks", row._id, {
      status: "running",
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.mdImportWorker.processChunk, {
      chunkId: row._id,
    });
  }
  if (!next.length && active === 0) await finalizeFile(ctx, run, file);
}

export async function cancelRun(
  ctx: WriteCtx,
  run: Doc<"importRuns">,
): Promise<void> {
  if (run.status !== "running") return;
  await ctx.db.patch("importRuns", run._id, {
    cancelled: true,
    updatedAt: Date.now(),
  });
  for (const file of run.files) {
    if (file.status === "pending") {
      await dropSource(ctx, run._id, file);
      await patchRunFile(ctx, run._id, file.name, { status: "cancelled" });
    } else if (file.status === "processing") {
      await pumpFile(ctx, run._id, file.name);
    }
  }
}

export async function failStaleRun(
  ctx: WriteCtx,
  run: Doc<"importRuns">,
): Promise<void> {
  await cancelRun(ctx, run);
  const current = await ctx.db.get("importRuns", run._id);
  if (!current) return;
  for (const file of current.files) {
    if (!isTerminal(file.status)) {
      await finishFile(ctx, run.userId, file.name, STALE_RUN_REASON);
    }
  }
  await ctx.db.patch("importRuns", run._id, {
    status: "error",
    error: STALE_RUN_REASON,
    dismissed: true,
    updatedAt: Date.now(),
  });
}

export async function beginFile(
  ctx: WriteCtx,
  {
    runId,
    fileName,
    textHash,
    chunkTotal,
  }: {
    runId: Id<"importRuns">;
    fileName: string;
    textHash: string;
    chunkTotal: number;
  },
): Promise<"started" | "cached" | "stop"> {
  const run = await ctx.db.get("importRuns", runId);
  const file = run && runFileOf(run, fileName);
  if (!run || !file || file.status !== "pending") return "stop";
  await dropSource(ctx, runId, file);
  if (run.cancelled) {
    await patchRunFile(ctx, runId, fileName, { status: "cancelled" });
    return "stop";
  }
  if (await cachedFile(ctx, run.userId, fileName, textHash)) {
    await patchRunFile(ctx, runId, fileName, { status: "done", cached: true });
    return "cached";
  }
  await startFile(ctx, run.userId, {
    name: fileName,
    chunkTotal,
    textHash,
    runId,
  });
  await patchRunFile(ctx, runId, fileName, { status: "processing" });
  return "started";
}

export async function addChunks(
  ctx: WriteCtx,
  {
    runId,
    fileName,
    total,
    chunks,
  }: {
    runId: Id<"importRuns">;
    fileName: string;
    total: number;
    chunks: { index: number; text: string; hash: string }[];
  },
): Promise<void> {
  const run = await ctx.db.get("importRuns", runId);
  const file = run && runFileOf(run, fileName);
  if (!run || !file || file.status !== "processing") return;
  const now = Date.now();
  let hits = 0;
  for (const chunk of chunks) {
    const cached = await ctx.db
      .query("importChunks")
      .withIndex("by_user_hash", (q) =>
        q
          .eq("userId", run.userId)
          .eq("cacheHash", chunk.hash)
          .eq("status", "done"),
      )
      .first();
    const base = {
      userId: run.userId,
      createdAt: now,
      runId,
      fileName,
      index: chunk.index,
      total,
      cacheHash: chunk.hash,
      attempts: 0,
      updatedAt: now,
    };
    if (cached?.result !== undefined) {
      hits += 1;
      await ctx.db.insert("importChunks", {
        ...base,
        status: "done",
        result: cached.result,
      });
    } else {
      await ctx.db.insert("importChunks", {
        ...base,
        status: "pending",
        text: chunk.text,
      });
    }
  }
  if (hits) await advanceFile(ctx, run.userId, fileName, hits);
}

export async function failFile(
  ctx: WriteCtx,
  runId: Id<"importRuns">,
  fileName: string,
  reason: string,
): Promise<void> {
  const run = await ctx.db.get("importRuns", runId);
  const file = run && runFileOf(run, fileName);
  if (!run || !file || isTerminal(file.status)) return;
  if (file.status === "processing") {
    if (file.error === undefined) {
      await patchRunFile(ctx, runId, fileName, { error: reason });
    }
    await pumpFile(ctx, runId, fileName);
    return;
  }
  await dropSource(ctx, runId, file);
  await startFile(ctx, run.userId, { name: fileName, chunkTotal: 0, runId });
  await finishFile(ctx, run.userId, fileName, reason);
  await patchRunFile(ctx, runId, fileName, { status: "error", error: reason });
}

function storedOutcome(
  chunk: Doc<"importChunks">,
  outcome: ChunkOutcome,
): Pick<Doc<"importChunks">, "status" | "result" | "error"> {
  if (outcome.status === "done") {
    return fitsField(outcome.result)
      ? { status: "done", result: outcome.result }
      : {
          status: "skipped",
          result: JSON.stringify(
            skippedPart(
              `Part ${chunk.index + 1} was too large to save and was skipped.`,
            ),
          ),
        };
  }
  if (outcome.status === "skipped") {
    return {
      status: "skipped",
      result: JSON.stringify(skippedPart(outcome.warning)),
    };
  }
  if (outcome.status === "failed") {
    return { status: "failed", error: outcome.error };
  }
  return { status: "cancelled" };
}

export async function settleChunk(
  ctx: WriteCtx,
  chunkId: Id<"importChunks">,
  outcome: ChunkOutcome,
): Promise<void> {
  const chunk = await ctx.db.get("importChunks", chunkId);
  if (!chunk || !isActiveChunk(chunk.status)) return;
  const stored = storedOutcome(chunk, outcome);
  await ctx.db.patch("importChunks", chunkId, {
    ...stored,
    text: undefined,
    attempts: chunk.attempts + 1,
    updatedAt: Date.now(),
  });
  if (stored.status !== "cancelled") {
    await advanceFile(ctx, chunk.userId, chunk.fileName, 1);
  }
  if (stored.status === "failed") {
    const run = await ctx.db.get("importRuns", chunk.runId);
    const file = run && runFileOf(run, chunk.fileName);
    if (file && file.error === undefined) {
      await patchRunFile(ctx, chunk.runId, chunk.fileName, {
        error: stored.error,
      });
    }
  }
  await pumpFile(ctx, chunk.runId, chunk.fileName);
}

export async function retryChunk(
  ctx: WriteCtx,
  chunkId: Id<"importChunks">,
  note: string,
  waitMs: number,
): Promise<void> {
  const chunk = await ctx.db.get("importChunks", chunkId);
  if (!chunk || !isActiveChunk(chunk.status)) return;
  await ctx.db.patch("importChunks", chunkId, {
    status: "retrying",
    attempts: chunk.attempts + 1,
    updatedAt: Date.now(),
  });
  await noteFileRetry(ctx, chunk.userId, chunk.fileName, note);
  await ctx.scheduler.runAfter(waitMs, internal.mdImportWorker.processChunk, {
    chunkId,
  });
}

async function chunkParts(
  ctx: ReadCtx,
  runId: Id<"importRuns">,
  fileName: string,
): Promise<MdExtraction[]> {
  const rows = [
    ...(await chunksWith(ctx, runId, fileName, "done").collect()),
    ...(await chunksWith(ctx, runId, fileName, "skipped").collect()),
  ].sort((a, b) => a.index - b.index);
  return rows.flatMap((row) => {
    const parsed = row.result ? parseStoredExtraction(row.result) : null;
    return parsed ? [parsed] : [];
  });
}

async function savedFileParts(
  ctx: ReadCtx,
  row: Doc<"importFiles">,
): Promise<MdExtraction[]> {
  if (row.result !== undefined) {
    const parsed = parseStoredExtraction(row.result);
    return parsed ? [parsed] : [];
  }
  if (!row.runId) return [];
  return [fileExtraction(row.name, await chunkParts(ctx, row.runId, row.name))];
}

export async function runExtraction(
  ctx: ReadCtx,
  run: Doc<"importRuns">,
): Promise<MdExtraction> {
  const rows = await userFiles(ctx, run.userId);
  const parts: MdExtraction[] = [];
  for (const file of run.files) {
    const row = rows.find((candidate) => candidate.name === file.name);
    if (file.status === "done" && file.cached) {
      if (row) parts.push(...(await savedFileParts(ctx, row)));
      continue;
    }
    if (file.status !== "done" && file.status !== "error") continue;
    const fileParts = await chunkParts(ctx, run._id, file.name);
    const total = row?.runId === run._id ? row.chunkTotal : fileParts.length;
    parts.push(
      fileExtraction(
        file.name,
        fileParts,
        file.status === "error"
          ? { reason: file.error ?? "unknown error", total }
          : undefined,
      ),
    );
  }
  return mergeExtractions(parts);
}

export async function savedExtraction(
  ctx: ReadCtx,
  userId: Id<"users">,
): Promise<MdExtraction | null> {
  const rows = (await userFiles(ctx, userId))
    .filter((row) => row.status === "done")
    .sort((a, b) => a.createdAt - b.createdAt);
  const parts: MdExtraction[] = [];
  for (const row of rows) parts.push(...(await savedFileParts(ctx, row)));
  return mergedOrNull(parts);
}

export function runView(run: Doc<"importRuns">, stale: boolean): ImportRunView {
  return {
    runId: run._id,
    status: stale ? "error" : run.status,
    error: stale ? STALE_RUN_REASON : (run.error ?? null),
    files: run.files.map((file) => ({ name: file.name, status: file.status })),
  };
}

export async function clearUserImports(
  ctx: WriteCtx,
  userId: Id<"users">,
): Promise<void> {
  for (const run of await userRuns(ctx, userId)) {
    for (const file of run.files) {
      if (
        file.storageId &&
        (await ctx.db.system.get("_storage", file.storageId))
      ) {
        await ctx.storage.delete(file.storageId);
      }
    }
    await ctx.db.delete("importRuns", run._id);
  }
  const chunks = await ctx.db
    .query("importChunks")
    .withIndex("by_user_hash", (q) => q.eq("userId", userId))
    .collect();
  for (const chunk of chunks) {
    await ctx.db.delete("importChunks", chunk._id);
  }
  for (const row of await userFiles(ctx, userId)) {
    await ctx.db.delete("importFiles", row._id);
  }
}
