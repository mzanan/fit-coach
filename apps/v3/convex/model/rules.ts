import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { liveOnly } from "./tombstones";

export interface UserRuleView {
  key: string;
  value: string;
  setAt: number;
}

export function ruleView(rule: Doc<"userRules">): UserRuleView {
  return { key: rule.key, value: rule.value, setAt: rule.createdAt };
}

export async function activeRules(
  ctx: QueryCtx,
  userId: Id<"users">,
  key?: string,
): Promise<Doc<"userRules">[]> {
  const rows = await ctx.db
    .query("userRules")
    .withIndex("by_user_active_key", (q) =>
      key === undefined
        ? q.eq("userId", userId).eq("active", true)
        : q.eq("userId", userId).eq("active", true).eq("key", key),
    )
    .collect();
  return liveOnly(rows).sort(
    (a, b) => b.createdAt - a.createdAt || b._creationTime - a._creationTime,
  );
}
