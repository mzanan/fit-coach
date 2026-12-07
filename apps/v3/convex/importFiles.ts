import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./functions";
import { assertTextSize } from "./model/jsonSize";
import type { UserMutationCtx } from "./model/writeContext";

export const STALE_IMPORT_MS = 10 * 60 * 1000;

export const IMPORT_RESULT_MAX_BYTES = 900 * 1024;

export interface ImportFileStatus {
  name: string;
  status: "processing" | "done" | "error";
  chunkIndex: number;
  chunkTotal: number;
  error: string | null;
  createdAt: number;
  startedAt: number;
  updatedAt: number;
}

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

async function userFiles(
  ctx: QueryCtx,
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
  ctx: UserMutationCtx,
  rows: Doc<"importFiles">[],
  patch: Partial<Doc<"importFiles">>,
): Promise<void> {
  for (const row of rows) {
    await ctx.db.patch("importFiles", row._id, patch);
  }
}

const processing = (row: Doc<"importFiles">) => row.status === "processing";

export const start = userMutation({
  args: { name: v.string(), chunkTotal: v.number(), textHash: v.string() },
  handler: async (ctx, { name, chunkTotal, textHash }) => {
    const now = Date.now();
    const [existing, ...duplicates] = await userFiles(ctx, ctx.user._id, name);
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
      startedAt: now,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch("importFiles", existing._id, fields);
      return;
    }
    await ctx.db.insert("importFiles", {
      userId: ctx.user._id,
      name,
      createdAt: now,
      ...fields,
    });
  },
});

export const cached = userQuery({
  args: { name: v.string(), textHash: v.string() },
  handler: async (ctx, { name, textHash }): Promise<string | null> => {
    const [row] = (await userFiles(ctx, ctx.user._id, name)).filter(
      (file) => file.status === "done" && file.textHash === textHash,
    );
    return row?.result ?? null;
  },
});

export const progress = userMutation({
  args: { name: v.string(), chunkIndex: v.number() },
  handler: async (ctx, { name, chunkIndex }) => {
    await patchFiles(ctx, await userFiles(ctx, ctx.user._id, name), {
      chunkIndex,
      error: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const touch = userMutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    await patchFiles(
      ctx,
      (await userFiles(ctx, ctx.user._id, name)).filter(processing),
      { updatedAt: Date.now() },
    );
  },
});

export const latestActivity = userQuery({
  args: {},
  handler: async (ctx): Promise<number | null> => {
    const rows = await userFiles(ctx, ctx.user._id);
    return rows.length ? Math.max(...rows.map((row) => row.updatedAt)) : null;
  },
});

export const noteRetry = userMutation({
  args: { name: v.string(), note: v.string() },
  handler: async (ctx, { name, note }) => {
    await patchFiles(
      ctx,
      (await userFiles(ctx, ctx.user._id, name)).filter(processing),
      { error: assertTextSize("Import note", note), updatedAt: Date.now() },
    );
  },
});

export const finish = userMutation({
  args: {
    name: v.string(),
    error: v.union(v.string(), v.null()),
    result: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { name, error, result }) => {
    await patchFiles(ctx, await userFiles(ctx, ctx.user._id, name), {
      status: error ? "error" : "done",
      error: error ?? undefined,
      result:
        result === null
          ? undefined
          : assertTextSize("Import result", result, IMPORT_RESULT_MAX_BYTES),
      updatedAt: Date.now(),
    });
  },
});

export const failProcessing = userMutation({
  args: { reason: v.string() },
  handler: async (ctx, { reason }) => {
    await patchFiles(
      ctx,
      (await userFiles(ctx, ctx.user._id)).filter(processing),
      { status: "error", error: reason, updatedAt: Date.now() },
    );
  },
});

export const failStale = userMutation({
  args: { reason: v.string() },
  handler: async (ctx, { reason }) => {
    const now = Date.now();
    await patchFiles(
      ctx,
      (await userFiles(ctx, ctx.user._id)).filter(
        (row) => processing(row) && row.updatedAt < now - STALE_IMPORT_MS,
      ),
      { status: "error", error: reason, updatedAt: now },
    );
  },
});

export const clear = userMutation({
  args: {},
  handler: async (ctx) => {
    for (const row of await userFiles(ctx, ctx.user._id)) {
      await ctx.db.delete("importFiles", row._id);
    }
  },
});

export const savedResults = userQuery({
  args: {},
  handler: async (ctx): Promise<string[]> =>
    (await userFiles(ctx, ctx.user._id))
      .filter((row) => row.status === "done")
      .sort((a, b) => a.createdAt - b.createdAt)
      .flatMap((row) => (row.result ? [row.result] : [])),
});

export const list = userQuery({
  args: {},
  handler: async (ctx): Promise<ImportFileStatus[]> =>
    (await userFiles(ctx, ctx.user._id))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(toStatus),
});
