"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useAccountReady } from "@/hooks/useAccountReady";
import { useProfileView } from "@/hooks/useProfileView";

export function useSettingsIndex() {
  const ready = useAccountReady();
  const view = useProfileView();
  const { data: latestScan } = useQuery(
    api.bodyScans.latestTakenAt,
    ready ? {} : "skip",
  );
  if (!view || latestScan === undefined) return undefined;
  return { view, latestScan };
}
