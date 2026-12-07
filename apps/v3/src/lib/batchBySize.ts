export function batchBySize<T>(
  items: T[],
  sizeOf: (item: T) => number,
  maxSize: number,
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let currentSize = 0;
  for (const item of items) {
    const size = sizeOf(item);
    if (current.length && currentSize + size > maxSize) {
      batches.push(current);
      current = [];
      currentSize = 0;
    }
    current.push(item);
    currentSize += size;
  }
  if (current.length) batches.push(current);
  return batches;
}
