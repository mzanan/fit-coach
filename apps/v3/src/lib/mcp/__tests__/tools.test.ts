import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  mcpReceiptKey,
  mcpToolRoute,
  MCP_TOOL_NAMES,
  splitIdempotencyKey,
  withIdempotencyKey,
} from "@/lib/mcp/tools";

describe("mcp tools", () => {
  it("sends memory and coach writes to the write route", () => {
    expect(mcpToolRoute("memory")).toBe("write");
    expect(mcpToolRoute("log_meal")).toBe("write");
    expect(mcpToolRoute("get_today")).toBe("read");
  });

  it("exposes every coach tool once", () => {
    expect(new Set(MCP_TOOL_NAMES).size).toBe(MCP_TOOL_NAMES.length);
    expect(MCP_TOOL_NAMES).toContain("search_catalog");
    expect(MCP_TOOL_NAMES).toContain("close_day");
  });

  it("adds an optional idempotency key to object schemas", () => {
    const schema = withIdempotencyKey(z.object({ steps: z.number() }));
    expect(schema.parse({ steps: 1, idempotency_key: "k" })).toEqual({
      steps: 1,
      idempotency_key: "k",
    });
    expect(() => schema.parse({ steps: 1, idempotency_key: "" })).toThrow();
  });

  it("splits the key from the tool input", () => {
    expect(splitIdempotencyKey({ steps: 1, idempotency_key: "k" })).toEqual({
      idempotencyKey: "k",
      rest: { steps: 1 },
    });
    expect(splitIdempotencyKey(undefined)).toEqual({ rest: {} });
  });

  it("namespaces receipt keys by day", () => {
    expect(mcpReceiptKey("2026-01-05", "md:1")).toBe("mcp:2026-01-05:md:1");
  });
});
