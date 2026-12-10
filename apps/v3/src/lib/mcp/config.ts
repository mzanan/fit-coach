import type { McpAuthOptions } from "@clerk/mcp-tools/next";

export const MCP_PATH = "/api/mcp";

export const mcpAuthOptions = {
  resourceUrl:
    process.env.MCP_RESOURCE_URL ?? `http://localhost:3042${MCP_PATH}`,
  discoverable: false,
} satisfies McpAuthOptions;
