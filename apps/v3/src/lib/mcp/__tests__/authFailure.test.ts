import { McpTokenVerificationError, withClerkMcpAuth } from "@clerk/mcp-tools/next";
import { afterEach, expect, it, vi } from "vitest";
import { logMcpAuthFailure } from "../authFailure";

afterEach(() => vi.restoreAllMocks());

const url = "https://example.org/api/mcp";

it.each([
  [undefined, "missing_token", undefined],
  ["Bearer private-value", "invalid_token", "audience-mismatch"],
] as const)("keeps the OAuth challenge for %s", async (authorization, reason, detail) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const handler = withClerkMcpAuth(async () => new Response("unexpected"), {
    resourceUrl: url,
    discoverable: true,
    onAuthFailure: logMcpAuthFailure,
    verifyToken: async () => {
      throw new McpTokenVerificationError(
        "token-verification-failed",
        "OAuth audience mismatch. private-value",
      );
    },
  });
  const headers = new Headers({ "content-type": "application/json" });
  if (authorization) headers.set("authorization", authorization);
  const response = await handler(new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call" }),
  }));
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain("resource_metadata");
  expect(warn).toHaveBeenCalledWith("[mcp] auth rejected", {
    reason, detail, method: "POST", hasAuthorization: !!authorization,
  });
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private-value");
});
