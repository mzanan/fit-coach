import "server-only";

import type { McpServer, ServerContext } from "@modelcontextprotocol/server";
import { isClerkAuthInfo } from "@clerk/mcp-tools/next";
import { ConvexError } from "convex/values";
import { coachToolSpecs } from "@/lib/ai/coachToolSpecs";
import { callConvexTool } from "@/lib/mcp/convexTools";
import {
  MCP_TOOL_NAMES,
  mcpToolRoute,
  splitIdempotencyKey,
  toolError,
  toolTextContent,
  withIdempotencyKey,
} from "@/lib/mcp/tools";

function convexErrorText(error: unknown): string | null {
  if (!(error instanceof ConvexError)) return null;
  return typeof error.data === "string" ? error.data : error.message;
}

export function registerFitCoachTools(server: McpServer): void {
  const specs = coachToolSpecs(true);
  for (const name of MCP_TOOL_NAMES) {
    const spec = specs[name];
    const route = mcpToolRoute(name);
    server.registerTool(
      name,
      {
        description: spec.description,
        inputSchema:
          route === "write"
            ? withIdempotencyKey(spec.inputSchema)
            : spec.inputSchema,
      },
      (async (input: unknown, ctx: ServerContext) => {
        const authInfo = ctx.http?.authInfo;
        if (!isClerkAuthInfo(authInfo)) return toolError("Sign in required");
        const { idempotencyKey, rest } = splitIdempotencyKey(input);
        try {
          return toolTextContent(
            await callConvexTool({
              clerkId: authInfo.extra.userId,
              route,
              tool: name,
              input: rest,
              idempotencyKey,
            }),
          );
        } catch (error) {
          const message = convexErrorText(error);
          if (message) return toolError(message);
          throw error;
        }
      }) as never,
    );
  }
}
