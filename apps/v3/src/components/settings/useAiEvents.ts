"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useAccountReady } from "@/hooks/useAccountReady";
import { useProfileView } from "@/hooks/useProfileView";
import { profileTimezone } from "@/lib/dates";

export function useAiEvents() {
  const ready = useAccountReady();
  const view = useProfileView();
  const { data: events } = useQuery(api.aiEvents.recent, ready ? {} : "skip");
  if (!view || !events) return undefined;
  return {
    events,
    timezone: profileTimezone(view.profile?.timezone),
  };
}
