import { v } from "convex/values";
import type { MdExtraction } from "@/lib/ai/mdExtraction";
import { NO_CREDENTIAL } from "@/lib/ai/mdChunkExtract";
import {
  IMPORT_ALREADY_RUNNING,
  IMPORT_MAX_BYTES,
  IMPORT_TOO_LARGE,
} from "@/lib/constants";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { userMutation, userQuery } from "./functions";
import {
  cancelRun,
  clearUserImports,
  failStaleRun,
  isStale,
  runExtraction,
  runView,
  savedExtraction,
  userRuns,
  type ImportRunView,
} from "./mdImportStore";
import { getOwned } from "./model/ownership";
import { claimUpload, dropUpload } from "./model/uploads";
import type { UserMutationCtx } from "./model/writeContext";

export type StartResult = { runId: Id<"importRuns"> } | { error: string };

async function discardUploads(
  ctx: UserMutationCtx,
  storageIds: Id<"_storage">[],
): Promise<void> {
  for (const storageId of storageIds) {
    await dropUpload(ctx, ctx.user._id, storageId);
  }
}

async function refusal(
  ctx: UserMutationCtx,
  files: { name: string; storageId: Id<"_storage"> }[],
): Promise<string | null> {
  if (!files.length) return "Nothing to import";
  let bytes = 0;
  let missing: string | null = null;
  for (const file of files) {
    const size = await claimUpload(ctx, ctx.user._id, file.storageId);
    if (size === null) missing ??= file.name;
    else bytes += size;
  }
  if (missing) return `The upload of ${missing} was not found. Try again.`;
  const names = new Set(files.map((file) => file.name));
  if (names.size !== files.length) {
    return "Two files share the same name. Rename one and try again.";
  }
  if (bytes > IMPORT_MAX_BYTES) return IMPORT_TOO_LARGE;
  const credential = await ctx.db
    .query("aiCredentials")
    .withIndex("by_user_provider", (q) => q.eq("userId", ctx.user._id))
    .first();
  if (!credential) return NO_CREDENTIAL;
  const now = Date.now();
  for (const run of await userRuns(ctx, ctx.user._id)) {
    if (run.status !== "running") continue;
    if (!(await isStale(ctx, run, now))) return IMPORT_ALREADY_RUNNING;
    await failStaleRun(ctx, run);
  }
  return null;
}

export const generateUploadUrl = userMutation({
  args: {},
  handler: async (ctx): Promise<string> => ctx.storage.generateUploadUrl(),
});

export const start = userMutation({
  args: {
    files: v.array(v.object({ name: v.string(), storageId: v.id("_storage") })),
  },
  handler: async (ctx, { files }): Promise<StartResult> => {
    const refused = await refusal(ctx, files);
    if (refused) {
      await discardUploads(
        ctx,
        files.map((file) => file.storageId),
      );
      return { error: refused };
    }
    const now = Date.now();
    const runId = await ctx.db.insert("importRuns", {
      userId: ctx.user._id,
      createdAt: now,
      status: "running",
      cancelled: false,
      dismissed: false,
      files: files.map((file) => ({
        name: file.name,
        storageId: file.storageId,
        status: "pending" as const,
        cached: false,
      })),
      updatedAt: now,
    });
    for (const file of files) {
      await ctx.scheduler.runAfter(0, internal.mdImportWorker.processFile, {
        runId,
        fileName: file.name,
      });
    }
    return { runId };
  },
});

export const cancel = userMutation({
  args: { runId: v.id("importRuns") },
  handler: async (ctx, { runId }): Promise<boolean> => {
    const run = await getOwned(ctx, runId, ctx.user._id);
    if (!run) return false;
    await cancelRun(ctx, run);
    return true;
  },
});

export const forget = userMutation({
  args: { runId: v.id("importRuns") },
  handler: async (ctx, { runId }): Promise<boolean> => {
    const run = await getOwned(ctx, runId, ctx.user._id);
    if (!run) return false;
    await cancelRun(ctx, run);
    await ctx.db.patch("importRuns", runId, { dismissed: true });
    return true;
  },
});

export const clear = userMutation({
  args: {},
  handler: async (ctx) => {
    await clearUserImports(ctx, ctx.user._id);
  },
});

export const current = userQuery({
  args: {},
  handler: async (ctx): Promise<ImportRunView | null> => {
    const [run] = await userRuns(ctx, ctx.user._id);
    if (!run || run.dismissed) return null;
    return runView(run, await isStale(ctx, run, Date.now()));
  },
});

export const extraction = userQuery({
  args: { runId: v.id("importRuns") },
  handler: async (ctx, { runId }): Promise<MdExtraction | null> => {
    const run = await getOwned(ctx, runId, ctx.user._id);
    if (!run || run.status !== "done") return null;
    return runExtraction(ctx, run);
  },
});

export const saved = userQuery({
  args: {},
  handler: async (ctx): Promise<MdExtraction | null> =>
    savedExtraction(ctx, ctx.user._id),
});
