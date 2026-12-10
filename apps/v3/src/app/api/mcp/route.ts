import { withClerkMcpAuth } from "@clerk/mcp-tools/next";
import { createMcpHandler } from "mcp-handler";
import { mcpAuthOptions } from "@/lib/mcp/config";
import { MCP_INSTRUCTIONS } from "@/lib/mcp/instructions";
import { registerFitCoachTools } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler = createMcpHandler(registerFitCoachTools, {
  serverInfo: { name: "fit-coach-v3", version: "1.0.0" },
  instructions: MCP_INSTRUCTIONS,
});

const authHandler = withClerkMcpAuth(handler, mcpAuthOptions);

export { authHandler as GET, authHandler as POST, authHandler as DELETE };
