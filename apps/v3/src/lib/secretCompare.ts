export function secretsEqual(given: string, expected: string): boolean {
  const length = Math.max(given.length, expected.length);
  let diff = given.length ^ expected.length;
  for (let index = 0; index < length; index++) {
    diff |= (given.charCodeAt(index) || 0) ^ (expected.charCodeAt(index) || 0);
  }
  return diff === 0;
}
