"use client";

import { useMemo, useState } from "react";

import type { Doc } from "@convex/_generated/dataModel";
import { normalizeSearch } from "@/lib/search";

export type QualityFilter = "all" | "clean" | "oily";

export function useCatalogFilter(items: Doc<"catalogItems">[]) {
  const [query, setQuery] = useState("");
  const [quality, setQuality] = useState<QualityFilter>("all");

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);
    return items.filter((item) => {
      const matchesQuery =
        q === "" ||
        normalizeSearch(item.name).includes(q) ||
        normalizeSearch(item.place ?? "").includes(q);
      const matchesQuality =
        quality === "all" ? true : item.fatQuality === quality;
      return matchesQuery && matchesQuality;
    });
  }, [items, query, quality]);

  const isFiltering = query.trim() !== "" || quality !== "all";

  function clear() {
    setQuery("");
    setQuality("all");
  }

  return { query, setQuery, quality, setQuality, filtered, isFiltering, clear };
}
