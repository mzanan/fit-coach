import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildCoachTools } from "@/lib/ai/coachTools";
import { TOOL_RULES, withToolRules } from "@/lib/ai/toolRules";
import type { Profile } from "@/lib/db/schema";

const profile = {
  user_id: "u1",
  timezone: "Asia/Ho_Chi_Minh",
} as unknown as Profile;

describe("tool rules", () => {
  const base = buildCoachTools("u1", profile, "2026-11-16", true);
  const tools = withToolRules(base);

  it("names only tools the coach registers", () => {
    expect(Object.keys(TOOL_RULES).filter((name) => !(name in base))).toEqual(
      [],
    );
  });

  it("carries each moved prompt rule in its own tool description", () => {
    for (const [name, rule] of Object.entries(TOOL_RULES)) {
      expect(tools[name]?.description).toContain(rule);
    }
  });

  it("keeps the moved rules out of the shared tool set the MCP server uses", () => {
    expect(base.log_fatigue?.description).not.toContain(TOOL_RULES.log_fatigue);
  });
});
