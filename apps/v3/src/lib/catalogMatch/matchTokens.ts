import { normalizeSearch } from "@/lib/search";

const STOPWORDS: ReadonlySet<string> = new Set([
  "a",
  "al",
  "and",
  "an",
  "con",
  "de",
  "del",
  "e",
  "el",
  "en",
  "for",
  "in",
  "la",
  "las",
  "lo",
  "los",
  "mi",
  "mis",
  "my",
  "o",
  "of",
  "on",
  "or",
  "para",
  "por",
  "the",
  "to",
  "un",
  "una",
  "unas",
  "unos",
  "with",
  "y",
]);

const NEGATORS: ReadonlySet<string> = new Set(["no", "sin", "without"]);

const PLURAL_SUFFIXES = ["s", "es"];

export function contentTokens(text: string): string[] {
  const tokens = normalizeSearch(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token && !STOPWORDS.has(token));
  return [...new Set(tokens)];
}

export function isQuantityToken(token: string): boolean {
  return /^\p{N}/u.test(token);
}

export function termTokens(text: string): string[] {
  return contentTokens(text).filter((token) => !isQuantityToken(token));
}

function isPluralOf(longer: string, shorter: string): boolean {
  if (PLURAL_SUFFIXES.some((suffix) => longer === `${shorter}${suffix}`))
    return true;
  return shorter.endsWith("z") && longer === `${shorter.slice(0, -1)}ces`;
}

export function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  return a.length > b.length ? isPluralOf(a, b) : isPluralOf(b, a);
}

export function negatedTokens(tokens: readonly string[]): string[] {
  return tokens.filter(
    (_, index) => index > 0 && NEGATORS.has(tokens[index - 1] ?? ""),
  );
}

export function affirmedTokens(tokens: readonly string[]): string[] {
  const negated = negatedTokens(tokens);
  return tokens.filter(
    (token) => !NEGATORS.has(token) && !negated.includes(token),
  );
}

export function negationConflict(
  a: readonly string[],
  b: readonly string[],
): boolean {
  const clash = (negated: string[], affirmed: string[]) =>
    negated.some((token) => containsToken(affirmed, token));
  return (
    clash(negatedTokens(a), affirmedTokens(b)) ||
    clash(negatedTokens(b), affirmedTokens(a))
  );
}

export function containsToken(
  tokens: readonly string[],
  token: string,
): boolean {
  return tokens.some((candidate) => tokensMatch(candidate, token));
}

export function headName(name: string): string {
  const head = name.split("(")[0]?.trim();
  return head || name;
}

export function aliasKey(text: string): string {
  return contentTokens(text).join(" ");
}
