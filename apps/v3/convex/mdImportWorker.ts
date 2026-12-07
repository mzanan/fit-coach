import { v } from "convex/values";
import { batchBySize } from "@/lib/batchBySize";
import { chunkMarkdown } from "@/lib/ai/mdExtraction";
import {
  extractChunk,
  extractionCacheKey,
  importChunkSize,
  NO_CREDENTIAL,
} from "@/lib/ai/mdChunkExtract";
import {
  backoffMs,
  classifyChunkError,
  CHUNK_MAX_RETRIES,
  errorReason,
  rejectedPart,
  REQUEST_TIMEOUT_MS,
  retryNote,
  type ChunkFailure,
} from "@/lib/ai/mdImportRetry";
import { structuredRoutingWith } from "@/lib/ai/modelCatalog";
import type { ModelRef } from "@/lib/ai/models";
import { sha256Hex } from "@/lib/sha256Hex";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";
import {
  internalSystemAction,
  internalSystemMutation,
  internalSystemQuery,
} from "./functions";
import { touchFile } from "./importFiles";
import { catalogSources } from "./model/catalogSources";
import { loadModelRef } from "./model/modelRef";
import {
  addChunks as addChunkRows,
  beginFile as beginFileRow,
  failFile as failFileRow,
  isActiveChunk,
  pumpFile,
  retryChunk as retryChunkRow,
  runFileOf,
  settleChunk as settleChunkRow,
  type ChunkOutcome,
} from "./mdImportStore";

const CHUNK_BATCH_BYTES = 1024 * 1024;

const fileArgs = { runId: v.id("importRuns"), fileName: v.string() };

const outcome = v.union(
  v.object({ status: v.literal("done"), result: v.string() }),
  v.object({ status: v.literal("skipped"), warning: v.string() }),
  v.object({ status: v.literal("failed"), error: v.string() }),
  v.object({ status: v.literal("cancelled") }),
);

export const fileWork = internalSystemQuery({
  args: fileArgs,
  handler: async (
    ctx,
    { runId, fileName },
  ): Promise<{
    userId: Id<"users">;
    storageId: Id<"_storage"> | null;
  } | null> => {
    const run = await ctx.db.get("importRuns", runId);
    const file = run && runFileOf(run, fileName);
    if (!run || run.cancelled || file?.status !== "pending") return null;
    return { userId: run.userId, storageId: file.storageId ?? null };
  },
});

export const beginFile = internalSystemMutation({
  args: { ...fileArgs, textHash: v.string(), chunkTotal: v.number() },
  handler: async (ctx, args): Promise<"started" | "cached" | "stop"> =>
    beginFileRow(ctx, args),
});

export const addChunks = internalSystemMutation({
  args: {
    ...fileArgs,
    total: v.number(),
    chunks: v.array(
      v.object({ index: v.number(), text: v.string(), hash: v.string() }),
    ),
  },
  handler: async (ctx, args) => {
    await addChunkRows(ctx, args);
  },
});

export const pump = internalSystemMutation({
  args: fileArgs,
  handler: async (ctx, { runId, fileName }) => {
    await pumpFile(ctx, runId, fileName);
  },
});

export const failFile = internalSystemMutation({
  args: { ...fileArgs, reason: v.string() },
  handler: async (ctx, { runId, fileName, reason }) => {
    await failFileRow(ctx, runId, fileName, reason);
  },
});

export const chunkWork = internalSystemQuery({
  args: { chunkId: v.id("importChunks") },
  handler: async (
    ctx,
    { chunkId },
  ): Promise<
    | { kind: "cancelled" }
    | {
        kind: "work";
        userId: Id<"users">;
        index: number;
        total: number;
        text: string;
        attempts: number;
      }
    | null
  > => {
    const chunk = await ctx.db.get("importChunks", chunkId);
    if (!chunk || !isActiveChunk(chunk.status)) return null;
    const run = await ctx.db.get("importRuns", chunk.runId);
    if (!run || run.cancelled) return { kind: "cancelled" };
    return {
      kind: "work",
      userId: chunk.userId,
      index: chunk.index,
      total: chunk.total,
      text: chunk.text ?? "",
      attempts: chunk.attempts,
    };
  },
});

export const touchChunk = internalSystemMutation({
  args: { chunkId: v.id("importChunks") },
  handler: async (ctx, { chunkId }) => {
    const chunk = await ctx.db.get("importChunks", chunkId);
    if (chunk) await touchFile(ctx, chunk.userId, chunk.fileName);
  },
});

export const settleChunk = internalSystemMutation({
  args: { chunkId: v.id("importChunks"), outcome },
  handler: async (ctx, { chunkId, outcome }) => {
    await settleChunkRow(ctx, chunkId, outcome);
  },
});

export const retryChunk = internalSystemMutation({
  args: { chunkId: v.id("importChunks"), note: v.string(), waitMs: v.number() },
  handler: async (ctx, { chunkId, note, waitMs }) => {
    await retryChunkRow(ctx, chunkId, note, waitMs);
  },
});

async function readAndQueue(
  ctx: ActionCtx,
  runId: Id<"importRuns">,
  fileName: string,
): Promise<void> {
  const work = await ctx.runQuery(internal.mdImportWorker.fileWork, {
    runId,
    fileName,
  });
  if (!work) return;
  const blob = work.storageId ? await ctx.storage.get(work.storageId) : null;
  if (!blob) throw new Error("The uploaded file is gone. Start it again.");
  const text = (await blob.text()).trim();
  const ref = await loadModelRef(ctx, work.userId);
  if (!ref) throw new Error(NO_CREDENTIAL);
  const chunks = text ? chunkMarkdown(text, importChunkSize(ref)) : [];
  const begun = await ctx.runMutation(internal.mdImportWorker.beginFile, {
    runId,
    fileName,
    textHash: await sha256Hex(extractionCacheKey(text)),
    chunkTotal: chunks.length,
  });
  if (begun !== "started") return;
  const hashed = await Promise.all(
    chunks.map(async (chunkText, index) => ({
      index,
      text: chunkText,
      hash: await sha256Hex(extractionCacheKey(chunkText)),
    })),
  );
  const batches = batchBySize(
    hashed,
    (chunk) => chunk.text.length * 3,
    CHUNK_BATCH_BYTES,
  );
  for (const batch of batches) {
    await ctx.runMutation(internal.mdImportWorker.addChunks, {
      runId,
      fileName,
      total: chunks.length,
      chunks: batch,
    });
  }
  await ctx.runMutation(internal.mdImportWorker.pump, { runId, fileName });
}

export const processFile = internalSystemAction({
  args: fileArgs,
  handler: async (ctx, { runId, fileName }) => {
    try {
      await readAndQueue(ctx, runId, fileName);
    } catch (error) {
      await ctx.runMutation(internal.mdImportWorker.failFile, {
        runId,
        fileName,
        reason: errorReason(error),
      });
    }
  },
});

type ChunkStep =
  ChunkOutcome | { status: "retry"; failure: ChunkFailure & { kind: "retry" } };

async function extractWithTimeout(
  ref: ModelRef,
  work: { index: number; total: number; text: string },
  routeOnly: string[] | undefined,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const result = await extractChunk(ref, work.text, work.index, work.total, {
      signal: controller.signal,
      routeOnly,
    });
    return JSON.stringify(result);
  } finally {
    clearTimeout(timer);
  }
}

async function runChunk(
  ctx: ActionCtx,
  work: { userId: Id<"users">; index: number; total: number; text: string },
  attempt: number,
): Promise<ChunkStep> {
  const ref = await loadModelRef(ctx, work.userId);
  if (!ref) return { status: "failed", error: NO_CREDENTIAL };
  const label = `${ref.provider}/${ref.model}`;
  let routeOnly: string[] | null | undefined;
  try {
    routeOnly = await structuredRoutingWith(ref, catalogSources(ctx));
  } catch {
    return {
      status: "retry",
      failure: {
        kind: "retry",
        reason: `Could not verify structured output support for ${ref.model}`,
        waitMs: backoffMs(attempt),
      },
    };
  }
  if (routeOnly === null) {
    return {
      status: "failed",
      error: `Model ${ref.model} has no provider with structured output`,
    };
  }
  try {
    return {
      status: "done",
      result: await extractWithTimeout(ref, work, routeOnly),
    };
  } catch (error) {
    const failure = classifyChunkError(error, label, work.index, attempt);
    return failure.kind === "retry"
      ? { status: "retry", failure }
      : { status: "skipped", warning: failure.warning };
  }
}

export const processChunk = internalSystemAction({
  args: { chunkId: v.id("importChunks") },
  handler: async (ctx, { chunkId }) => {
    const work = await ctx.runQuery(internal.mdImportWorker.chunkWork, {
      chunkId,
    });
    if (!work) return;
    if (work.kind === "cancelled") {
      await ctx.runMutation(internal.mdImportWorker.settleChunk, {
        chunkId,
        outcome: { status: "cancelled" },
      });
      return;
    }
    const attempt = work.attempts + 1;
    let step: ChunkStep;
    try {
      await ctx.runMutation(internal.mdImportWorker.touchChunk, { chunkId });
      step = await runChunk(ctx, work, attempt);
    } catch (error) {
      step = {
        status: "skipped",
        warning: rejectedPart(work.index, errorReason(error)),
      };
    }
    if (step.status !== "retry") {
      await ctx.runMutation(internal.mdImportWorker.settleChunk, {
        chunkId,
        outcome: step,
      });
      return;
    }
    const { reason, waitMs } = step.failure;
    if (attempt > CHUNK_MAX_RETRIES) {
      await ctx.runMutation(internal.mdImportWorker.settleChunk, {
        chunkId,
        outcome: { status: "failed", error: reason },
      });
      return;
    }
    await ctx.runMutation(internal.mdImportWorker.retryChunk, {
      chunkId,
      note: retryNote(reason, attempt, waitMs),
      waitMs,
    });
  },
});
