import type { Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { writeSource } from "../schema";

export type WriteSource = Infer<typeof writeSource>;

export type LiveWriteSource = Exclude<WriteSource, "legacy">;

export interface WriteContext {
  source: LiveWriteSource;
  receiptId?: Id<"writeReceipts">;
}

export type UserMutationCtx = MutationCtx & {
  user: Doc<"users">;
  write: WriteContext;
};
