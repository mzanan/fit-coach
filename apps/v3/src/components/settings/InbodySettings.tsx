"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { InbodyCard } from "@/components/settings/InbodyCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAccountReady } from "@/hooks/useAccountReady";

export function InbodySettings() {
  const ready = useAccountReady();
  const { data: aiReady } = useQuery(
    api.bodyScans.visionAvailable,
    ready ? {} : "skip",
  );
  if (aiReady === undefined) return <Skeleton className="h-64 w-full" />;
  return <InbodyCard aiReady={aiReady} />;
}
