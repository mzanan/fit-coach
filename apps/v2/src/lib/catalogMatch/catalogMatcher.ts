export type MatchLabel = "alias" | "strong" | "partial";

export interface MatchableItem {
  id: string;
  name: string;
  place: string | null;
}

export interface AliasEntry {
  item_id: string;
  alias_norm: string;
}

export interface CatalogCandidate {
  id: string;
  label: MatchLabel;
  term: string;
  coverage: number;
}

export interface CatalogMatcher {
  match(
    terms: readonly string[],
    items: readonly MatchableItem[],
    aliases: readonly AliasEntry[],
  ): CatalogCandidate[];
}
