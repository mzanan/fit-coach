import { hostname } from "node:os";

type WorkerEnv = Record<string, string | undefined>;

export interface WorkerConfig {
  convexUrl: string;
  workerKey: string;
  valkeyHost: string;
  valkeyPort: number;
  consumer: string;
  concurrency: number;
  encryptionKey: string | undefined;
}

function required(env: WorkerEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function optional(env: WorkerEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function positiveInt(env: WorkerEnv, name: string, fallback: number): number {
  const raw = optional(env, name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

export function loadConfig(env: WorkerEnv = process.env): WorkerConfig {
  return {
    convexUrl: required(env, "NEXT_PUBLIC_CONVEX_URL"),
    workerKey: required(env, "WORKER_KEY"),
    valkeyHost: optional(env, "VALKEY_HOST") ?? "127.0.0.1",
    valkeyPort: positiveInt(env, "VALKEY_PORT", 6379),
    consumer: optional(env, "VALKEY_CONSUMER") ?? `worker-${hostname()}`,
    concurrency: positiveInt(env, "VALKEY_CONCURRENCY", 3),
    encryptionKey: optional(env, "INTEGRATIONS_ENC_KEY"),
  };
}
