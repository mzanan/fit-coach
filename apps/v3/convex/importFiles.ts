import type { ImportFileStatus } from "@/lib/mdImportStatus";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { userQuery } from "./functions";
import { assertTextSize } from "./model/jsonSize";

export type { ImportFileStatus };

export const STALE_IMPORT_MS = 10 * 60 * 1000;

export const IMPORT_RESULT_MAX_BYTES = 900 * 1024;

type ReadCtx = Pick<QueryCtx, "db">;
type WriteCtx = Pick<MutationCtx, "db">;

function toStatus(row: Doc<"importFiles">): ImportFileStatus {
  return {
    name: row.name,
    status: row.status,
    chunkIndex: row.chunkIndex,
    chunkTotal: row.chunkTotal,
    error: row.error ?? null,
    createdAt: row.createdAt,
    startedAt: row.startedAt,
    updatedAt: row.updatedAt,
  };
}

export async function userFiles(
  ctx: ReadCtx,
  userId: Id<"users">,
  name?: string,
): Promise<Doc<"importFiles">[]> {
  return await ctx.db
    .query("importFiles")
    .withIndex("by_user_name", (q) =>
      name === undefined
        ? q.eq("userId", userId)
        : q.eq("userId", userId).eq("name", name),
    )
    .collect();
}

async function patchFiles(
  ctx: WriteCtx,
  rows: Doc<"importFiles">[],
  patch: Partial<Doc<"importFiles">>,
): Promise<void> {
  for (const row of rows) {
    await ctx.db.patch("importFiles", row._id, patch);
  }
}

const processing = (row: Doc<"importFiles">) => row.status === "processing";

export async function startFile(
  ctx: WriteCtx,
  userId: Id<"users">,
  {
    name,
    chunkTotal,
    textHash,
    runId,
  }: {
    name: string;
    chunkTotal: number;
    textHash?: string;
    runId: Id<"importRuns">;
  },
): Promise<void> {
  const now = Date.now();
  const [existing, ...duplicates] = await userFiles(ctx, userId, name);
  for (const duplicate of duplicates) {
    await ctx.db.delete("importFiles", duplicate._id);
  }
  const fields = {
    status: "processing" as const,
    chunkIndex: 0,
    chunkTotal,
    error: undefined,
    textHash,
    result: undefined,
    runId,
    startedAt: now,
    updatedAt: now,
  };
  if (existing) {
    await ctx.db.patch("importFiles", existing._id, fields);
    return;
  }
  await ctx.db.insert("importFiles", {
    userId,
    name,
    createdAt: now,
    ...fields,
  });
}

export async function cachedFile(
  ctx: ReadCtx,
  userId: Id<"users">,
  name: string,
  textHash: string,
): Promise<Doc<"importFiles"> | null> {
  const [row] = (await userFiles(ctx, userId, name)).filter(
    (file) =>
      file.status === "done" &&
      file.textHash === textHash &&
      (file.result !== undefined || file.runId !== undefined),
  );
  return row ?? null;
}

export async function advanceFile(
  ctx: WriteCtx,
  userId: Id<"users">,
  name: string,
  parts: number,
): Promise<void> {
  const now = Date.now();
  for (const row of (await userFiles(ctx, userId, name)).filter(processing)) {
    await ctx.db.patch("importFiles", row._id, {
      chunkIndex: Math.min(row.chunkIndex + parts, row.chunkTotal),
      error: undefined,
      updatedAt: now,
    });
  }
}

export async function touchFile(
  ctx: WriteCtx,
  userId: Id<"users">,
  name: string,
): Promise<void> {
  await patchFiles(
    ctx,
    (await userFiles(ctx, userId, name)).filter(processing),
    { updatedAt: Date.now() },
  );
}

export async function noteFileRetry(
  ctx: WriteCtx,
  userId: Id<"users">,
  name: string,
  note: string,
): Promise<void> {
  await patchFiles(
    ctx,
    (await userFiles(ctx, userId, name)).filter(processing),
    { error: assertTextSize("Import note", note), updatedAt: Date.now() },
  );
}

export async function finishFile(
  ctx: WriteCtx,
  userId: Id<"users">,
  name: string,
  error: string | null,
): Promise<void> {
  const rows = await userFiles(ctx, userId, name);
  const now = Date.now();
  for (const row of rows) {
    await ctx.db.patch("importFiles", row._id, {
      status: error ? "error" : "done",
      error: error ? assertTextSize("Import error", error) : undefined,
      chunkIndex: error ? row.chunkIndex : row.chunkTotal,
      updatedAt: now,
    });
  }
}

export async function failProcessingFiles(
  ctx: WriteCtx,
  userId: Id<"users">,
  reason: string,
  names: string[],
): Promise<void> {
  const wanted = new Set(names);
  await patchFiles(
    ctx,
    (await userFiles(ctx, userId)).filter(
      (row) => processing(row) && wanted.has(row.name),
    ),
    { status: "error", error: reason, updatedAt: Date.now() },
  );
}

export async function clearFiles(
  ctx: WriteCtx,
  userId: Id<"users">,
): Promise<void> {
  for (const row of await userFiles(ctx, userId)) {
    await ctx.db.delete("importFiles", row._id);
  }
}

export async function latestFileActivity(
  ctx: ReadCtx,
  userId: Id<"users">,
  runId?: Id<"importRuns">,
): Promise<number | null> {
  const rows = (await userFiles(ctx, userId)).filter(
    (row) => runId === undefined || row.runId === runId,
  );
  return rows.length ? Math.max(...rows.map((row) => row.updatedAt)) : null;
}

export const latestActivity = userQuery({
  args: {},
  handler: async (ctx): Promise<number | null> =>
    latestFileActivity(ctx, ctx.user._id),
});

export const list = userQuery({
  args: {},
  handler: async (ctx): Promise<ImportFileStatus[]> =>
    (await userFiles(ctx, ctx.user._id))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(toStatus),
});
