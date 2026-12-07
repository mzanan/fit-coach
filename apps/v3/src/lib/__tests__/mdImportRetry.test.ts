import { APICallError } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  backoffMs,
  classifyChunkError,
  retryAfterMs,
  retryNote,
} from "@/lib/ai/mdImportRetry";
import { batchBySize } from "@/lib/batchBySize";
import { importProgressLabel, uniqueSourceNames } from "@/lib/mdImportStatus";

function apiError(statusCode: number | undefined, retryAfter?: string) {
  return new APICallError({
    message: `HTTP ${statusCode}`,
    url: "https://api.test",
    requestBodyValues: {},
    statusCode,
    responseHeaders: retryAfter ? { "retry-after": retryAfter } : undefined,
  });
}

describe("md import retries", () => {
  it("doubles the backoff up to one minute", () => {
    expect([1, 2, 3, 4, 5].map(backoffMs)).toEqual([
      10_000, 20_000, 40_000, 60_000, 60_000,
    ]);
  });

  it("reads Retry-After in seconds with a default and a cap", () => {
    expect(retryAfterMs("30")).toBe(30_000);
    expect(retryAfterMs(undefined)).toBe(60_000);
    expect(retryAfterMs("abc")).toBe(60_000);
    expect(retryAfterMs("9999")).toBe(300_000);
  });

  it("retries connection, timeout, 429 and 5xx errors and skips the rest", () => {
    const model = "groq/m";
    expect(
      classifyChunkError(new TypeError("fetch failed"), model, 0, 2),
    ).toEqual({
      kind: "retry",
      reason: "Could not reach groq/m",
      waitMs: 20_000,
    });
    const timeout = new Error("aborted");
    timeout.name = "AbortError";
    expect(classifyChunkError(timeout, model, 0, 1)).toEqual({
      kind: "retry",
      reason: "groq/m did not respond within 120s",
      waitMs: 10_000,
    });
    expect(classifyChunkError(apiError(429, "5"), model, 0, 1)).toEqual({
      kind: "retry",
      reason: "HTTP 429",
      waitMs: 5_000,
    });
    expect(classifyChunkError(apiError(503), model, 0, 1)).toMatchObject({
      kind: "retry",
      waitMs: 60_000,
    });
    expect(classifyChunkError(apiError(400), model, 2, 1)).toEqual({
      kind: "skip",
      warning: "Part 3 was rejected and skipped: HTTP 400",
    });
    expect(classifyChunkError(new z.ZodError([]), model, 0, 1)).toEqual({
      kind: "skip",
      warning: "Part 1 could not be parsed and was skipped.",
    });
    expect(retryNote("Could not reach groq/m", 1, 10_000)).toBe(
      "Could not reach groq/m. Retry 2 in 10s",
    );
  });
});

describe("md import helpers", () => {
  it("batches items by size", () => {
    expect(batchBySize([3, 3, 3, 9, 1], (n) => n, 6)).toEqual([
      [3, 3],
      [3],
      [9],
      [1],
    ]);
  });

  it("renames repeated source names", () => {
    expect(
      uniqueSourceNames([
        { name: "a.md", text: "1" },
        { name: "a.md", text: "2" },
        { name: "b.md", text: "3" },
      ]).map((source) => source.name),
    ).toEqual(["a.md", "a.md (2)", "b.md"]);
  });

  it("labels the file being read", () => {
    const file = {
      name: "b.md",
      status: "processing" as const,
      chunkIndex: 1,
      chunkTotal: 4,
      error: null,
      createdAt: 0,
      startedAt: 0,
      updatedAt: 0,
    };
    expect(
      importProgressLabel(
        [
          { name: "a.md", status: "done" },
          { name: "b.md", status: "processing" },
        ],
        [file],
      ),
    ).toBe("b.md (2 of 2), part 2 of 4");
    expect(importProgressLabel([{ name: "a.md", status: "pending" }], [])).toBe(
      "Starting",
    );
  });
});
