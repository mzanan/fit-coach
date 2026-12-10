import { ConvexError } from "convex/values";
import { secretsEqual } from "@/lib/secretCompare";
import { env } from "../_generated/server";

export const MCP_UNAUTHORIZED = "MCP server not authorized";

export function assertMcpKey(mcpKey: string): void {
  const expected = env.MCP_KEY;
  if (!expected || !secretsEqual(mcpKey, expected)) {
    throw new ConvexError(MCP_UNAUTHORIZED);
  }
}
