import { createMcpHandler } from "mcp-handler";
import { describe, expect, it } from "vitest";
import { mcpHandlerOptions } from "@/lib/mcp/config";

const MODERN_PROTOCOL = "2026-07-28";

const handler = createMcpHandler((server) => {
  server.registerTool("ping", { description: "ping" }, async () => ({
    content: [{ type: "text", text: "pong" }],
  }));
}, mcpHandlerOptions);

function post(body: unknown, headers: Record<string, string> = {}) {
  return handler(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}

describe("mcp handler options", () => {
  it("tells clients the tool list never changes", async () => {
    const response = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      },
    });
    expect(await response.text()).toContain('"tools":{"listChanged":false}');
  });

  it("refuses a listen request without opening a stream", async () => {
    const response = await post(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "subscriptions/listen",
        params: {
          notifications: { toolsListChanged: true },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": MODERN_PROTOCOL,
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      },
      {
        "mcp-protocol-version": MODERN_PROTOCOL,
        "mcp-method": "subscriptions/listen",
      },
    );
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({ id: 2, error: {} });
  });
});
