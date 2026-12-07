import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { userQuery } from "./functions";
import { liveOnly } from "./model/tombstones";

export interface PendingItemView {
  _id: Doc<"pendingItems">["_id"];
  kind: string;
  text: string;
  dueOn: string | null;
  doneOn: string | null;
}

const NO_DUE_DAY = "9999-12-31";

function byListOrder(a: Doc<"pendingItems">, b: Doc<"pendingItems">): number {
  const aDone = a.doneOn !== undefined;
  const bDone = b.doneOn !== undefined;
  if (aDone !== bDone) return aDone ? 1 : -1;
  if (aDone && bDone && a.doneOn !== b.doneOn) {
    return (b.doneOn ?? "").localeCompare(a.doneOn ?? "");
  }
  const due = (a.dueOn ?? NO_DUE_DAY).localeCompare(b.dueOn ?? NO_DUE_DAY);
  return due !== 0 ? due : b.createdAt - a.createdAt;
}

export const list = userQuery({
  args: { includeDone: v.boolean(), limit: v.number() },
  handler: async (ctx, { includeDone, limit }): Promise<PendingItemView[]> => {
    const rows = await ctx.db
      .query("pendingItems")
      .withIndex("by_user_done", (q) =>
        includeDone
          ? q.eq("userId", ctx.user._id)
          : q.eq("userId", ctx.user._id).eq("doneOn", undefined),
      )
      .collect();
    return liveOnly(rows)
      .sort(byListOrder)
      .slice(0, Math.max(0, limit))
      .map((item) => ({
        _id: item._id,
        kind: item.kind,
        text: item.text,
        dueOn: item.dueOn ?? null,
        doneOn: item.doneOn ?? null,
      }));
  },
});
