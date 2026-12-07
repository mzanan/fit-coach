import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { AI_EVENT_RETENTION_MS, pruneAiEvents } from "./model/aiEvents";
import { setup } from "./testing/harness.fixture";

describe("aiEvents", () => {
  it("logs events and lists the newest first", async () => {
    const { asA } = await setup();
    await asA.mutation(api.aiEvents.log, { kind: "turn_limit_hit" });
    await asA.mutation(api.aiEvents.log, {
      kind: "provider_error",
      provider: "groq",
      model: "m",
      detail: "boom",
    });
    const events = await asA.query(api.aiEvents.recent, {});
    expect(events).toHaveLength(2);
    expect(events.map((event) => event.kind).sort()).toEqual([
      "provider_error",
      "turn_limit_hit",
    ]);
    expect(
      events.find((event) => event.kind === "provider_error"),
    ).toMatchObject({
      provider: "groq",
      model: "m",
      detail: "boom",
    });
  });

  it("stores the exchange detail as JSON", async () => {
    const { asA } = await setup();
    const detail = {
      messageId: "msg-1",
      promptHash: "abc",
      promptChars: 10,
      inputTokens: 5,
      tools: ["log_meal"],
    };
    await asA.mutation(api.aiEvents.logExchange, {
      provider: "groq",
      model: "m",
      detail,
    });
    const [event] = await asA.query(api.aiEvents.recent, {});
    expect(event.kind).toBe("exchange");
    expect(JSON.parse(event.detail ?? "")).toEqual(detail);
  });

  it("rejects an oversized detail", async () => {
    const { asA } = await setup();
    await expect(
      asA.mutation(api.aiEvents.log, {
        kind: "tool_gate",
        detail: "x".repeat(300 * 1024),
      }),
    ).rejects.toThrow("AI event detail is");
  });

  it("prunes events older than the retention window for one user", async () => {
    const { t, userAId, userBId } = await setup();
    const now = 100 * AI_EVENT_RETENTION_MS;
    await t.run(async (ctx) => {
      for (const userId of [userAId, userBId]) {
        await ctx.db.insert("aiEvents", {
          userId,
          kind: "exchange",
          createdAt: now - AI_EVENT_RETENTION_MS - 1,
        });
        await ctx.db.insert("aiEvents", {
          userId,
          kind: "exchange",
          createdAt: now - 1,
        });
      }
    });
    expect(await t.run((ctx) => pruneAiEvents(ctx, userAId, now))).toEqual({
      deleted: 1,
    });
    const left = await t.run((ctx) => ctx.db.query("aiEvents").collect());
    expect(left.filter((event) => event.userId === userAId)).toHaveLength(1);
    expect(left.filter((event) => event.userId === userBId)).toHaveLength(2);
  });
});
