import { withClerkMcpAuth } from "@clerk/mcp-tools/next";
import { createMcpHandler } from "mcp-handler";
import { mcpAuthOptions, mcpHandlerOptions } from "@/lib/mcp/config";
import { logMcpAuthFailure } from "@/lib/mcp/authFailure";
import { MCP_INSTRUCTIONS } from "@/lib/mcp/instructions";
import { registerFitCoachTools } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = createMcpHandler(registerFitCoachTools, {
  ...mcpHandlerOptions,
  instructions: MCP_INSTRUCTIONS,
});

const authHandler = withClerkMcpAuth(handler, {
  ...mcpAuthOptions,
  onAuthFailure: logMcpAuthFailure,
});

export { authHandler as GET, authHandler as POST, authHandler as DELETE };
