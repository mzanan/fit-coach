import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { env, type QueryCtx } from "../_generated/server";
import { assertServerKey } from "./serverKey";

export const MCP_UNAUTHORIZED = "MCP server not authorized";

export function assertMcpKey(mcpKey: string): void {
  assertServerKey(mcpKey, env.MCP_KEY, MCP_UNAUTHORIZED);
}

export const MCP_NO_ACCOUNT =
  "No Fit Coach account for this sign-in yet; open the app and sign in once.";
export const MCP_SEVERAL_ACCOUNTS =
  "More than one Fit Coach account matches this sign-in.";

export async function requireMcpUser(
  ctx: QueryCtx,
  clerkId: string,
): Promise<Doc<"users">> {
  const users = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
    .take(2);
  if (users.length > 1) throw new ConvexError(MCP_SEVERAL_ACCOUNTS);
  const [user] = users;
  if (!user) throw new ConvexError(MCP_NO_ACCOUNT);
  return user;
}
