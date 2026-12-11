import { env } from "../_generated/server";
import { assertServerKey } from "./serverKey";

export const WORKER_UNAUTHORIZED = "Worker not authorized";

export function assertWorkerKey(workerKey: string): void {
  assertServerKey(workerKey, env.WORKER_KEY, WORKER_UNAUTHORIZED);
}
