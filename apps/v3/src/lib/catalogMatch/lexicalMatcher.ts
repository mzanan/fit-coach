import type {
  AliasEntry,
  CatalogCandidate,
  CatalogMatcher,
  MatchableItem,
  MatchLabel,
} from "@/lib/catalogMatch/catalogMatcher";
import {
  containsToken,
  contentTokens,
  headName,
  isQuantityToken,
  negationConflict,
  termTokens as tokensOfTerm,
} from "@/lib/catalogMatch/matchTokens";

export const STRONG_HEAD_COVERAGE = 0.5;
export const PARTIAL_TERM_SHARE = 0.5;

export const LABEL_RANK: Record<MatchLabel, number> = {
  alias: 3,
  strong: 2,
  partial: 1,
};

export interface PreparedItem {
  item: MatchableItem;
  all: string[];
  head: string[];
}

export function prepareItem(item: MatchableItem): PreparedItem {
  const all = contentTokens(`${item.name} ${item.place ?? ""}`);
  const head = contentTokens(headName(item.name)).filter(
    (token) => !isQuantityToken(token),
  );
  return {
    item,
    all,
    head: head.length ? head : all.filter((token) => !isQuantityToken(token)),
  };
}

export function termLabel(
  termTokens: readonly string[],
  prepared: PreparedItem,
): { label: "strong" | "partial"; coverage: number } | null {
  if (!termTokens.length) return null;
  const hits = termTokens.filter((token) =>
    containsToken(prepared.all, token),
  ).length;
  if (!hits) return null;
  const coverage = prepared.head.length
    ? prepared.head.filter((token) => containsToken(termTokens, token)).length /
      prepared.head.length
    : 0;
  const leadsName = containsToken(termTokens, prepared.head[0] ?? "");
  const opposite = negationConflict(termTokens, prepared.all);
  if (
    hits === termTokens.length &&
    !opposite &&
    (coverage >= STRONG_HEAD_COVERAGE || leadsName)
  ) {
    return { label: "strong", coverage };
  }
  if (hits / termTokens.length >= PARTIAL_TERM_SHARE)
    return { label: "partial", coverage };
  return null;
}

function aliasHits(
  termTokens: readonly string[],
  aliasTokens: readonly string[],
  vocabulary: readonly string[],
): boolean {
  if (!aliasTokens.length || !termTokens.length) return false;
  if (aliasTokens.every((token) => containsToken(termTokens, token))) {
    return termTokens
      .filter((token) => !containsToken(aliasTokens, token))
      .every((token) => !containsToken(vocabulary, token));
  }
  return (
    termTokens.every((token) => containsToken(aliasTokens, token)) &&
    termTokens.every((token) => !containsToken(vocabulary, token))
  );
}

function outranks(next: CatalogCandidate, current: CatalogCandidate): boolean {
  const byLabel = LABEL_RANK[next.label] - LABEL_RANK[current.label];
  return byLabel === 0 ? next.coverage > current.coverage : byLabel > 0;
}

export const lexicalCatalogMatcher: CatalogMatcher = {
  match(terms, items, aliases: readonly AliasEntry[]) {
    const prepared = items.map(prepareItem);
    const vocabulary = [...new Set(prepared.flatMap((entry) => entry.all))];
    const liveIds = new Set(items.map((item) => item.id));
    const best = new Map<string, CatalogCandidate>();
    const offer = (candidate: CatalogCandidate) => {
      const current = best.get(candidate.id);
      if (!current || outranks(candidate, current))
        best.set(candidate.id, candidate);
    };
    for (const term of terms) {
      const termTokens = tokensOfTerm(term);
      if (!termTokens.length) continue;
      for (const alias of aliases) {
        if (!liveIds.has(alias.item_id)) continue;
        if (aliasHits(termTokens, tokensOfTerm(alias.alias_norm), vocabulary)) {
          offer({ id: alias.item_id, label: "alias", term, coverage: 1 });
        }
      }
      for (const entry of prepared) {
        const scored = termLabel(termTokens, entry);
        if (scored)
          offer({
            id: entry.item.id,
            label: scored.label,
            term,
            coverage: scored.coverage,
          });
      }
    }
    return [...best.values()];
  },
};

export function rankCandidates(
  candidates: readonly CatalogCandidate[],
  uses: ReadonlyMap<string, number>,
): CatalogCandidate[] {
  return [...candidates].sort(
    (a, b) =>
      LABEL_RANK[b.label] - LABEL_RANK[a.label] ||
      b.coverage - a.coverage ||
      (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0),
  );
}
