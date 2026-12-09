import { ConvexError } from "convex/values";

export const JSON_FIELD_MAX_BYTES = 256 * 1024;
export const HISTORY_ROW_MAX_BYTES = 768 * 1024;
export const STEP_MAX_BYTES = 768 * 1024;

const encoder = new TextEncoder();

export function assertTextSize(
  label: string,
  text: string,
  maxBytes = JSON_FIELD_MAX_BYTES,
): string {
  const bytes = encoder.encode(text).length;
  if (bytes > maxBytes) {
    throw new ConvexError(
      `${label} is ${bytes} bytes; the limit is ${maxBytes}.`,
    );
  }
  return text;
}

export function serializeJson(
  label: string,
  value: unknown,
  maxBytes = JSON_FIELD_MAX_BYTES,
): string {
  return assertTextSize(label, JSON.stringify(value ?? null), maxBytes);
}
