import { ConvexError } from "convex/values";
import { secretsEqual } from "@/lib/secretCompare";

export function assertServerKey(
  given: string,
  expected: string | undefined,
  message: string,
): void {
  if (!expected || !secretsEqual(given, expected)) {
    throw new ConvexError(message);
  }
}
