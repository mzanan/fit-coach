import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestKind, responseFacts } from "./providerResponse.fixture";
import {
  trackProviderTraffic,
  type ProviderTraffic,
} from "./providerTraffic.fixture";
import { percentiles } from "./runStats.fixture";

const GEMINI_SSE = [
  `data: ${JSON.stringify({ candidates: [], modelVersion: "gemini-3.5-flash-lite", usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 5, totalTokenCount: 905 } })}`,
  "",
  `data: ${JSON.stringify({ candidates: [], modelVersion: "gemini-3.5-flash-lite", usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 40, thoughtsTokenCount: 12, cachedContentTokenCount: 512 } })}`,
  "",
].join("\n");

const OPENAI_SSE = [
  `data: ${JSON.stringify({ model: "openai/gpt-oss-120b", choices: [] })}`,
  `data: ${JSON.stringify({ model: "openai/gpt-oss-120b", choices: [], usage: { prompt_tokens: 700, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 100 } } })}`,
  "data: [DONE]",
].join("\n");

const ANTHROPIC_SSE = [
  "event: message_start",
  `data: ${JSON.stringify({ type: "message_start", message: { model: "claude-haiku-5-5", usage: { input_tokens: 50, cache_read_input_tokens: 600, output_tokens: 1 } } })}`,
  "event: message_delta",
  `data: ${JSON.stringify({ type: "message_delta", usage: { output_tokens: 80 } })}`,
].join("\n");

describe("responseFacts", () => {
  it("reads the served model and the last usage of a Gemini stream", () => {
    expect(responseFacts(GEMINI_SSE)).toEqual({
      servedModel: "gemini-3.5-flash-lite",
      usage: { input: 900, output: 52, cached: 512, reasoning: 12 },
    });
  });

  it("reads an OpenAI-compatible stream", () => {
    expect(responseFacts(OPENAI_SSE)).toEqual({
      servedModel: "openai/gpt-oss-120b",
      usage: { input: 700, output: 30, cached: 100, reasoning: 0 },
    });
  });

  it("joins input and output across Anthropic events", () => {
    expect(responseFacts(ANTHROPIC_SSE)).toEqual({
      servedModel: "claude-haiku-5-5",
      usage: { input: 650, output: 80, cached: 600, reasoning: 0 },
    });
  });

  it("reads a plain JSON response", () => {
    const body = JSON.stringify({
      modelVersion: "gemini-3.5-flash-lite",
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 },
    });
    expect(responseFacts(body).usage.input).toBe(10);
  });
});

describe("requestKind", () => {
  it("splits main calls, side calls and other requests by shape", () => {
    expect(requestKind("POST", JSON.stringify({ tools: [{ name: "x" }] }))).toBe(
      "main",
    );
    expect(requestKind("POST", JSON.stringify({ contents: [] }))).toBe("side");
    expect(requestKind("GET", undefined)).toBe("other");
  });
});

describe("trackProviderTraffic", () => {
  const originalFetch = globalThis.fetch;
  let traffic: ProviderTraffic;
  const real = vi.fn(async () => new Response(GEMINI_SSE, { status: 200 }));

  beforeEach(() => {
    real.mockClear();
    globalThis.fetch = real as unknown as typeof fetch;
    traffic = trackProviderTraffic();
  });

  afterEach(() => {
    traffic.restore();
    globalThis.fetch = originalFetch;
  });

  const post = (body: unknown) =>
    fetch("https://provider.test", {
      method: "POST",
      body: JSON.stringify(body),
    });

  it("injects a fault on main calls only, then passes through", async () => {
    traffic.arm([{ match: "main", status: 503, body: "{}", times: 1 }]);
    expect((await post({ contents: [] })).status).toBe(200);
    expect((await post({ tools: [{}] })).status).toBe(503);
    expect((await post({ tools: [{}] })).status).toBe(200);
    await traffic.settle();
    expect(real).toHaveBeenCalledTimes(2);
    expect(
      traffic.records.map((record) => [record.kind, record.status, record.injected]),
    ).toEqual([
      ["side", 200, false],
      ["main", 503, true],
      ["main", 200, false],
    ]);
    expect(traffic.records[2].servedModel).toBe("gemini-3.5-flash-lite");
  });

  it("stops injecting after disarm", async () => {
    traffic.arm([
      { match: "main", status: 401, body: "{}", times: Number.POSITIVE_INFINITY },
    ]);
    expect((await post({ tools: [{}] })).status).toBe(401);
    traffic.disarm();
    expect((await post({ tools: [{}] })).status).toBe(200);
  });
});

describe("percentiles", () => {
  it("uses nearest rank", () => {
    expect(percentiles([5, 1, 3, 2, 4])).toEqual({ n: 5, p50Ms: 3, p95Ms: 5 });
    expect(percentiles([])).toBeNull();
  });
});
