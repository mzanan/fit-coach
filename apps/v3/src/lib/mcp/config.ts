import type { McpAuthOptions } from "@clerk/mcp-tools/next";
import type { McpHandlerOptions } from "mcp-handler";

export const MCP_PATH = "/api/mcp";

export const mcpHandlerOptions = {
  serverInfo: { name: "fit-coach-v3", version: "1.0.0" },
  capabilities: { tools: { listChanged: false } },
  maxSubscriptions: 0,
} satisfies McpHandlerOptions;

export const mcpAuthOptions = {
  resourceUrl:
    process.env.MCP_RESOURCE_URL || `http://localhost:3042${MCP_PATH}`,
  discoverable: false,
} satisfies McpAuthOptions;
