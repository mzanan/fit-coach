import type { MatchableItem } from "@/lib/catalogMatch/catalogMatcher";
import { prepareItem, termLabel } from "@/lib/catalogMatch/lexicalMatcher";
import {
  containsToken,
  termTokens as tokensOfTerm,
} from "@/lib/catalogMatch/matchTokens";

export type AliasSource = "correction" | "archive_successor";

export type AliasRejection =
  "empty" | "missing_item" | "already_named" | "names_other_item";

export function aliasRejection(
  term: string,
  targetId: string,
  liveItems: readonly MatchableItem[],
  source: AliasSource,
): AliasRejection | null {
  const termTokens = tokensOfTerm(term);
  if (!termTokens.length) return "empty";
  const target = liveItems.find((item) => item.id === targetId);
  if (!target) return "missing_item";
  if (termLabel(termTokens, prepareItem(target))?.label === "strong")
    return "already_named";
  const others = liveItems
    .filter((item) => item.id !== targetId)
    .map(prepareItem);
  if (others.some((other) => termLabel(termTokens, other)?.label === "strong"))
    return "names_other_item";
  if (source === "archive_successor") return null;
  const othersVocabulary = others.flatMap((other) => other.all);
  const onlyOtherWords = termTokens.every((token) =>
    containsToken(othersVocabulary, token),
  );
  return onlyOtherWords ? "names_other_item" : null;
}
