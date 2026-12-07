import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { userQuery } from "./functions";
import { liveOnly } from "./model/tombstones";

export interface HealthEventView {
  _id: Doc<"healthEvents">["_id"];
  kind: string;
  title: string;
  details: string | null;
  startedOn: string;
  resolvedOn: string | null;
}

export const list = userQuery({
  args: { includeResolved: v.boolean(), limit: v.number() },
  handler: async (
    ctx,
    { includeResolved, limit },
  ): Promise<HealthEventView[]> => {
    const rows = await ctx.db
      .query("healthEvents")
      .withIndex("by_user_started", (q) => q.eq("userId", ctx.user._id))
      .order("desc")
      .collect();
    return liveOnly(rows)
      .filter((event) => includeResolved || event.resolvedOn === undefined)
      .slice(0, Math.max(0, limit))
      .map((event) => ({
        _id: event._id,
        kind: event.kind,
        title: event.title,
        details: event.details ?? null,
        startedOn: event.startedOn,
        resolvedOn: event.resolvedOn ?? null,
      }));
  },
});
