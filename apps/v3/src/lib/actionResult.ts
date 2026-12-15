import { isRecord } from "@/lib/isRecord";

export interface ActionFailure {
  ok: false;
  error: string;
}

export function fail(error: string): ActionFailure {
  return { ok: false, error };
}

export function isActionFailure(value: unknown): value is ActionFailure {
  return (
    isRecord(value) && value.ok === false && typeof value.error === "string"
  );
}

export function unwrap<T>(value: T | ActionFailure): T {
  if (isActionFailure(value)) throw new Error(value.error);
  return value;
}
