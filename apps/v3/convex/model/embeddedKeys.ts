const KEY_LENGTH = 10;

export function newKey(taken: Iterable<string> = []): string {
  const used = new Set(taken);
  for (;;) {
    const key = Math.random()
      .toString(36)
      .slice(2, 2 + KEY_LENGTH);
    if (key.length === KEY_LENGTH && !used.has(key)) return key;
  }
}

export function newKeys(count: number, taken: Iterable<string> = []): string[] {
  const used = new Set(taken);
  const keys: string[] = [];
  for (let i = 0; i < count; i++) {
    const key = newKey(used);
    used.add(key);
    keys.push(key);
  }
  return keys;
}

export function withKeys<T>(
  entries: readonly T[],
  taken: Iterable<string> = [],
): { value: T; key: string }[] {
  const keys = newKeys(entries.length, taken);
  return entries.map((value, index) => ({ value, key: keys[index] }));
}
