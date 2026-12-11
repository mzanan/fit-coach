import { ConvexError } from "convex/values";

export function convexErrorText(error: unknown, fallback: string): string {
  if (error instanceof ConvexError && typeof error.data === "string") {
    return error.data;
  }
  return fallback;
}

export function convexErrorMessage(error: unknown): string | null {
  if (!(error instanceof ConvexError)) return null;
  return typeof error.data === "string" ? error.data : error.message;
}
