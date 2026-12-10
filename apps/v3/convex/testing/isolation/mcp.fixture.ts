import { expect } from "vitest";
import { api } from "../../_generated/api";
import { MCP_UNAUTHORIZED } from "../../model/mcpAuth";
import type { IsolationCases } from "../isolation.fixture";
import { asClerk, liveMealsOf, logSecretMealForA } from "../mcp.fixture";

export const isolationCases: IsolationCases = {
  "mcp:read": async (h) => {
    await logSecretMealForA(h);
    await expect(
      h.asB.query(api.mcp.read, {
        mcpKey: "guess",
        clerkId: asClerk("A").clerkId,
        tool: "get_today",
        input: {},
      }),
    ).rejects.toThrow(MCP_UNAUTHORIZED);
    const todayOfB = await h.t.query(api.mcp.read, {
      ...asClerk("B"),
      tool: "get_today",
      input: {},
    });
    expect(JSON.stringify(todayOfB)).not.toContain("Secret juice");
    const todayOfA = await h.t.query(api.mcp.read, {
      ...asClerk("A"),
      tool: "get_today",
      input: {},
    });
    expect(JSON.stringify(todayOfA)).toContain("Secret juice");
  },
  "mcp:write": async (h) => {
    await expect(
      h.asB.mutation(api.mcp.write, {
        mcpKey: "guess",
        clerkId: asClerk("A").clerkId,
        tool: "log_estimated_meal",
        input: {},
      }),
    ).rejects.toThrow(MCP_UNAUTHORIZED);
    await logSecretMealForA(h);
    expect(await liveMealsOf(h, h.userAId)).toHaveLength(1);
    expect(await liveMealsOf(h, h.userBId)).toHaveLength(0);
  },
};
