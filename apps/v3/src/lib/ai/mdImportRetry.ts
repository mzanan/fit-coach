import { APICallError } from "ai";
import { z } from "zod";

export const CHUNK_CONCURRENCY = 6;
export const CHUNK_MAX_RETRIES = 6;
export const REQUEST_TIMEOUT_MS = 120_000;

const DEFAULT_RETRY_AFTER_MS = 60_000;
const MAX_RETRY_AFTER_MS = 300_000;
const BACKOFF_BASE_MS = 10_000;
const BACKOFF_MAX_MS = 60_000;

export type ChunkFailure =
  | { kind: "retry"; reason: string; waitMs: number }
  | { kind: "skip"; warning: string };

export function retryAfterMs(header: string | undefined): number {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS)
    : DEFAULT_RETRY_AFTER_MS;
}

export function backoffMs(attempt: number): number {
  const exponent = Math.max(0, attempt - 1);
  return Math.min(BACKOFF_BASE_MS * 2 ** exponent, BACKOFF_MAX_MS);
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function isConnectionError(error: unknown): boolean {
  if (APICallError.isInstance(error)) return !error.statusCode;
  return error instanceof TypeError && /fetch failed/i.test(error.message);
}

export function errorReason(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

export function rejectedPart(index: number, reason: string): string {
  return `Part ${index + 1} was rejected and skipped: ${reason}`;
}

export function classifyChunkError(
  error: unknown,
  model: string,
  index: number,
  attempt: number,
): ChunkFailure {
  if (error instanceof z.ZodError) {
    return {
      kind: "skip",
      warning: `Part ${index + 1} could not be parsed and was skipped.`,
    };
  }
  if (isConnectionError(error)) {
    return {
      kind: "retry",
      reason: `Could not reach ${model}`,
      waitMs: backoffMs(attempt),
    };
  }
  if (isTimeoutError(error)) {
    return {
      kind: "retry",
      reason: `${model} did not respond within ${REQUEST_TIMEOUT_MS / 1000}s`,
      waitMs: backoffMs(attempt),
    };
  }
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 0;
    if (status === 429 || status >= 500) {
      return {
        kind: "retry",
        reason: error.message,
        waitMs: retryAfterMs(error.responseHeaders?.["retry-after"]),
      };
    }
  }
  return { kind: "skip", warning: rejectedPart(index, errorReason(error)) };
}

export function retryNote(
  reason: string,
  attempt: number,
  waitMs: number,
): string {
  return `${reason}. Retry ${attempt + 1} in ${Math.round(waitMs / 1000)}s`;
}
