export const BATCH_MAX_ROWS = 200;
export const CALL_MAX_BYTES = 800 * 1024;

const encoder = new TextEncoder();

export function byteSize(value: unknown): number {
  return encoder.encode(JSON.stringify(value) ?? "").length;
}

export interface RejectedRow {
  key: string;
  reason: string;
}

export interface Batches<T> {
  batches: T[][];
  rejected: RejectedRow[];
}

function badFieldName(name: string): string | null {
  if (name.startsWith("$")) return `field ${name} starts with $`;
  for (const char of name) {
    const code = char.charCodeAt(0);
    if (code < 32 || code >= 127) return `field ${name} is not plain ASCII`;
  }
  return null;
}

export function invalidFieldName(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = invalidFieldName(item);
      if (found) return found;
    }
    return null;
  }
  if (value === null || typeof value !== "object") return null;
  for (const [name, nested] of Object.entries(value)) {
    const found = badFieldName(name) ?? invalidFieldName(nested);
    if (found) return found;
  }
  return null;
}

export function toBatches<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
  {
    maxRows = BATCH_MAX_ROWS,
    maxBytes = CALL_MAX_BYTES,
    envelopeBytes = 256,
  }: { maxRows?: number; maxBytes?: number; envelopeBytes?: number } = {},
): Batches<T> {
  const batches: T[][] = [];
  const rejected: RejectedRow[] = [];
  let current: T[] = [];
  let currentBytes = envelopeBytes;
  for (const row of rows) {
    const badName = invalidFieldName(row);
    if (badName) {
      rejected.push({ key: keyOf(row), reason: `Invalid ${badName}` });
      continue;
    }
    const size = byteSize(row) + 1;
    if (size + envelopeBytes > maxBytes) {
      rejected.push({
        key: keyOf(row),
        reason: `Row is ${size} bytes; one call carries at most ${maxBytes - envelopeBytes}`,
      });
      continue;
    }
    if (current.length >= maxRows || currentBytes + size > maxBytes) {
      batches.push(current);
      current = [];
      currentBytes = envelopeBytes;
    }
    current.push(row);
    currentBytes += size;
  }
  if (current.length) batches.push(current);
  return { batches, rejected };
}
