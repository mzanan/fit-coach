"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useAccountReady } from "@/hooks/useAccountReady";
import { useLogicalToday } from "@/hooks/useLogicalToday";

export function useProfileView() {
  const ready = useAccountReady();
  const { data } = useQuery(api.profile.view, ready ? {} : "skip");
  const today = useLogicalToday(data?.dayConfig);
  if (!data || !today) return undefined;
  return { ...data, today };
}

export type ProfileView = NonNullable<ReturnType<typeof useProfileView>>;
