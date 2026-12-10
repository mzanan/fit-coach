import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { MCP_NO_ACCOUNT, MCP_SEVERAL_ACCOUNTS } from "./model/users";
import { MCP_UNAUTHORIZED } from "./model/mcpAuth";
import { setup } from "./testing/harness.fixture";
import { asClerk, liveMealsOf, logSecretMealForA } from "./testing/mcp.fixture";

afterEach(() => {
  vi.useRealTimers();
});

describe("MCP functions", () => {
  it("refuses calls without the server key", async () => {
    const h = await setup();
    asClerk("A");
    await expect(
      h.t.query(api.mcp.read, {
        mcpKey: "",
        clerkId: asClerk("A").clerkId,
        tool: "get_today",
        input: {},
      }),
    ).rejects.toThrow(MCP_UNAUTHORIZED);
  });

  it("refuses a Clerk user with no Fit Coach account", async () => {
    const h = await setup();
    await expect(
      h.t.query(api.mcp.read, {
        ...asClerk("A"),
        clerkId: "user_unknown",
        tool: "get_today",
        input: {},
      }),
    ).rejects.toThrow(MCP_NO_ACCOUNT);
  });

  it("records MCP writes with source mcp", async () => {
    const h = await setup();
    await logSecretMealForA(h, "md:2026-01-05:breakfast:1");
    const changes = await h.t.run((ctx) =>
      ctx.db.query("writeChanges").collect(),
    );
    const receipts = await h.t.run((ctx) =>
      ctx.db.query("writeReceipts").collect(),
    );
    expect(new Set(changes.map((change) => change.source))).toEqual(
      new Set(["mcp"]),
    );
    expect(receipts.map((receipt) => [receipt.key, receipt.source])).toEqual([
      [
        expect.stringMatching(
          /^mcp:\d{4}-\d{2}-\d{2}:md:2026-01-05:breakfast:1$/,
        ),
        "mcp",
      ],
    ]);
  });

  it("replays a repeated idempotency key instead of writing twice", async () => {
    const h = await setup();
    const first = await logSecretMealForA(h, "batch:1");
    const second = await logSecretMealForA(h, "batch:1");
    expect(second).toEqual(first);
    expect(await liveMealsOf(h, h.userAId)).toHaveLength(1);
  });

  it("writes again when a key is reused on a later day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-02T12:00:00Z"));
    const h = await setup();
    await logSecretMealForA(h, "breakfast:1");
    vi.setSystemTime(new Date("2026-03-03T12:00:00Z"));
    await logSecretMealForA(h, "breakfast:1");
    const meals = await liveMealsOf(h, h.userAId);
    expect(new Set(meals.map((meal) => meal.logicalDay)).size).toBe(2);
  });

  it("refuses a sign-in that matches several accounts", async () => {
    const h = await setup();
    await h.t.run((ctx) =>
      ctx.db.patch("users", h.userBId, { clerkId: asClerk("A").clerkId }),
    );
    await expect(
      h.t.query(api.mcp.read, {
        ...asClerk("A"),
        tool: "get_today",
        input: {},
      }),
    ).rejects.toThrow(MCP_SEVERAL_ACCOUNTS);
  });

  it("writes twice without a key", async () => {
    const h = await setup();
    await logSecretMealForA(h);
    await logSecretMealForA(h);
    expect(await liveMealsOf(h, h.userAId)).toHaveLength(2);
  });

  it("runs memory commands for the signed-in user only", async () => {
    const h = await setup();
    const created = await h.t.mutation(api.mcp.write, {
      ...asClerk("A"),
      tool: "memory",
      input: {
        command: "create",
        path: "/memories/diet.md",
        file_text: "# Diet\n- 2026-01-05: no lentils\n",
      },
    });
    expect(JSON.stringify(created)).not.toContain("error");
    const viewOfB = await h.t.mutation(api.mcp.write, {
      ...asClerk("B"),
      tool: "memory",
      input: { command: "view", path: "/memories" },
    });
    expect(JSON.stringify(viewOfB)).not.toContain("diet.md");
  });

  it("rejects a tool that is not a coach write", async () => {
    const h = await setup();
    await expect(
      h.t.mutation(api.mcp.write, {
        ...asClerk("A"),
        tool: "drop_everything",
        input: {},
      }),
    ).rejects.toThrow("Unknown write tool drop_everything.");
  });
});
