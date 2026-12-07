import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalUserMutation, userMutation } from "../functions";
import { findReceipt, receiptValue, withReceipt } from "../model/receipts";
import { softDelete } from "../model/tombstones";
import { tableWriter } from "../model/tableWriter";
import { changesOfReceipts, undoChanges } from "../model/undo";
import { isAuditedTable } from "../model/history";
import type { UserMutationCtx } from "../model/writeContext";

type Fields = Record<string, unknown>;

interface LooseDb {
  insert(table: string, value: Fields): Promise<string>;
  delete(table: string, id: string): Promise<void>;
}

function looseDb(ctx: UserMutationCtx): LooseDb {
  return ctx.db as unknown as LooseDb;
}

async function insertOwned(
  ctx: UserMutationCtx,
  table: string,
  fields: Fields,
): Promise<string> {
  return await looseDb(ctx).insert(table, { ...fields, userId: ctx.user._id });
}

const insertArgs = { table: v.string(), fields: v.any() };

export const insert = userMutation({
  args: insertArgs,
  handler: async (ctx, { table, fields }) => insertOwned(ctx, table, fields),
});

export const insertInternal = internalUserMutation({
  args: insertArgs,
  handler: async (ctx, { table, fields }) => insertOwned(ctx, table, fields),
});

export const patch = userMutation({
  args: { table: v.string(), id: v.string(), fields: v.any() },
  handler: async (ctx, { table, id, fields }) => {
    await tableWriter(ctx.db).patch(table, id, fields);
  },
});

export const remove = userMutation({
  args: { table: v.string(), id: v.string() },
  handler: async (ctx, { table, id }) => {
    await looseDb(ctx).delete(table, id);
  },
});

export const tombstone = userMutation({
  args: { table: v.string(), id: v.string() },
  handler: async (ctx, { table, id }) => {
    if (!isAuditedTable(table)) throw new Error(`${table} has no tombstones`);
    await softDelete(ctx, table, id);
  },
});

export const writeWithKey = userMutation({
  args: {
    key: v.string(),
    table: v.string(),
    id: v.optional(v.string()),
    fields: v.any(),
    noWrite: v.optional(v.boolean()),
    fail: v.optional(v.boolean()),
  },
  handler: async (ctx, { key, table, id, fields, noWrite, fail }) =>
    receiptValue(
      await withReceipt(
        ctx,
        {
          key,
          tool: `write_${table}`,
          input: { table, id, fields },
          source: "coach",
        },
        async () => {
          if (noWrite) return { logged: false };
          if (id) await tableWriter(ctx.db).patch(table, id, fields);
          const written = id ?? (await insertOwned(ctx, table, fields));
          if (fail) throw new Error("write failed");
          return { logged: true, id: written };
        },
        (result) => result.logged === false,
      ),
    ),
});

export const undoKey = userMutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const receipt = await findReceipt(ctx, ctx.user._id, key);
    return await undoChanges(
      ctx,
      await changesOfReceipts(ctx, receipt ? [receipt._id] : []),
    );
  },
});

export const undoChangeIds = userMutation({
  args: { ids: v.array(v.id("writeChanges")) },
  handler: async (ctx, { ids }) => {
    const changes = await Promise.all(
      ids.map((id: Id<"writeChanges">) => ctx.db.get("writeChanges", id)),
    );
    return await undoChanges(
      ctx,
      changes.flatMap((change) =>
        change && change.userId === ctx.user._id ? [change] : [],
      ),
    );
  },
});
