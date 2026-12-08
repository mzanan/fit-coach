import { ConvexError } from "convex/values";
import { secretsEqual } from "@/lib/secretCompare";
import { env } from "../_generated/server";

export const WORKER_UNAUTHORIZED = "Worker not authorized";

export function assertWorkerKey(workerKey: string): void {
  const expected = env.WORKER_KEY;
  if (!expected || !secretsEqual(workerKey, expected)) {
    throw new ConvexError(WORKER_UNAUTHORIZED);
  }
}
