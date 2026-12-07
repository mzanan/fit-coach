import { ConvexError } from "convex/values";
import { canonicalJson } from "../../src/lib/canonicalJson";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { assertTextSize, serializeJson } from "./jsonSize";
import type { LiveWriteSource, UserMutationCtx } from "./writeContext";

export const RECEIPT_KEY_MAX = 200;

export interface ReceiptCall {
  key: string;
  tool: string;
  input: unknown;
  source?: LiveWriteSource;
}

export type ReceiptOutcome<T> =
  { replayed: true; receipt: unknown } | { replayed: false; result: T };

export function receiptValue<T>(outcome: ReceiptOutcome<T>): unknown {
  return outcome.replayed ? outcome.receipt : outcome.result;
}

export async function findReceipt(
  ctx: QueryCtx,
  userId: Id<"users">,
  key: string,
): Promise<Doc<"writeReceipts"> | null> {
  return await ctx.db
    .query("writeReceipts")
    .withIndex("by_user_key", (q) => q.eq("userId", userId).eq("key", key))
    .unique();
}

export async function receiptsWithKeyPrefix(
  ctx: QueryCtx,
  userId: Id<"users">,
  prefix: string,
): Promise<Doc<"writeReceipts">[]> {
  return await ctx.db
    .query("writeReceipts")
    .withIndex("by_user_key", (q) =>
      q.eq("userId", userId).gte("key", prefix).lt("key", `${prefix}￿`),
    )
    .collect();
}

async function hasChanges(
  ctx: QueryCtx,
  receiptId: Id<"writeReceipts">,
): Promise<boolean> {
  const first = await ctx.db
    .query("writeChanges")
    .withIndex("by_receipt", (q) => q.eq("receiptId", receiptId))
    .first();
  return first !== null;
}

function checkedKey(key: string): string {
  if (key.length === 0 || key.length > RECEIPT_KEY_MAX) {
    throw new ConvexError(
      `Idempotency keys must have 1 to ${RECEIPT_KEY_MAX} characters.`,
    );
  }
  return key;
}

export async function withReceipt<T>(
  ctx: UserMutationCtx,
  call: ReceiptCall,
  write: () => Promise<T>,
  isFailure: (result: T) => boolean = () => false,
): Promise<ReceiptOutcome<T>> {
  const key = checkedKey(call.key);
  const inputJson = assertTextSize("Write input", canonicalJson(call.input));
  const existing = await findReceipt(ctx, ctx.user._id, key);
  if (existing) {
    if (existing.tool !== call.tool || existing.inputJson !== inputJson) {
      throw new ConvexError(
        `Idempotency key ${key} was already used for a different write; use a new key for new or corrected data.`,
      );
    }
    return {
      replayed: true,
      receipt:
        existing.receiptJson === undefined
          ? null
          : JSON.parse(existing.receiptJson),
    };
  }

  const source = call.source ?? ctx.write.source;
  const receiptId = await ctx.db.insert("writeReceipts", {
    userId: ctx.user._id,
    key,
    tool: call.tool,
    source,
    inputJson,
    createdAt: Date.now(),
  });
  const outer = { ...ctx.write };
  ctx.write.source = source;
  ctx.write.receiptId = receiptId;
  try {
    const result = await write();
    if (isFailure(result) && !(await hasChanges(ctx, receiptId))) {
      await ctx.db.delete("writeReceipts", receiptId);
    } else {
      await ctx.db.patch("writeReceipts", receiptId, {
        receiptJson: serializeJson("Write receipt", result),
      });
    }
    return { replayed: false, result };
  } finally {
    ctx.write.source = outer.source;
    ctx.write.receiptId = outer.receiptId;
  }
}

export interface WriteOnceCall {
  idempotencyKey?: string;
  tool: string;
  input: unknown;
  source?: LiveWriteSource;
}

export async function writeOnce<T>(
  ctx: UserMutationCtx,
  call: WriteOnceCall,
  write: () => Promise<T>,
  isFailure?: (result: T) => boolean,
): Promise<T> {
  if (call.idempotencyKey === undefined) return await write();
  const outcome = await withReceipt(
    ctx,
    {
      key: call.idempotencyKey,
      tool: call.tool,
      input: call.input,
      source: call.source ?? "coach",
    },
    write,
    isFailure,
  );
  return outcome.replayed ? (outcome.receipt as T) : outcome.result;
}
