import "server-only";

import { ConvexHttpClient } from "convex/browser";
import { api } from "@convex/_generated/api";
import type { McpToolRoute } from "@/lib/mcp/tools";

export interface McpToolCall {
  clerkId: string;
  route: McpToolRoute;
  tool: string;
  input: Record<string, unknown>;
  idempotencyKey?: string;
}

function serverConfig() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const mcpKey = process.env.MCP_KEY;
  if (!url || !mcpKey) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL and MCP_KEY must be set");
  }
  return { url, mcpKey };
}

export async function callConvexTool(call: McpToolCall): Promise<unknown> {
  const { url, mcpKey } = serverConfig();
  const client = new ConvexHttpClient(url);
  const identity = { mcpKey, clerkId: call.clerkId };
  if (call.route === "read") {
    return await client.query(api.mcp.read, {
      ...identity,
      tool: call.tool,
      input: call.input,
    });
  }
  return await client.mutation(api.mcp.write, {
    ...identity,
    tool: call.tool,
    input: call.input,
    idempotencyKey: call.idempotencyKey,
  });
}
