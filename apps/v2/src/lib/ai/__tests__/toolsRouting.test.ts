import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));

import { toolsRouting } from "@/lib/ai/capabilities";

const catalog = {
  data: [
    { id: "openrouter/free", supported_parameters: ["tools"] },
    { id: "vendor/tools-model", supported_parameters: ["tools"] },
    { id: "vendor/endpoints-without-tools", supported_parameters: ["tools"] },
    { id: "vendor/plain-model", supported_parameters: [] },
  ],
};

const endpoints: Record<string, { tag: string; supported_parameters: string[] }[]> = {
  "openrouter/free": [],
  "vendor/tools-model": [
    { tag: "fast", supported_parameters: ["tools"] },
    { tag: "slow", supported_parameters: [] },
  ],
  "vendor/endpoints-without-tools": [{ tag: "only", supported_parameters: [] }],
  "vendor/plain-model": [{ tag: "only", supported_parameters: [] }],
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

vi.stubGlobal(
  "fetch",
  vi.fn(async (url: string) => {
    if (url.endsWith("/models")) return json(catalog);
    const model = decodeURIComponent(url.split("/models/")[1].replace(/\/endpoints$/, ""));
    return json({ data: { endpoints: endpoints[model] ?? [] } });
  }),
);

afterEach(() => vi.clearAllMocks());

const route = (model: string) => toolsRouting({ provider: "openrouter", model, apiKey: "k" });

describe("OpenRouter tools routing", () => {
  it("lets aliases and routers with no listed endpoints use tools", async () => {
    expect(await route("openrouter/free")).toBeUndefined();
  });

  it("pins the endpoints that support tools", async () => {
    expect(await route("vendor/tools-model")).toEqual(["fast"]);
  });

  it("refuses models the catalog lists without tools", async () => {
    expect(await route("vendor/plain-model")).toBeNull();
  });

  it("refuses when no listed endpoint supports tools", async () => {
    expect(await route("vendor/endpoints-without-tools")).toBeNull();
  });
});
