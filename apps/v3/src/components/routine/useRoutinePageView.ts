"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useProfileView } from "@/hooks/useProfileView";
import { weekdayOf } from "@/lib/dates";

export function useRoutinePageView() {
  const profile = useProfileView();
  const slots = useQuery(api.routine.slots, profile ? {} : "skip");

  if (slots.isError) throw slots.error;
  if (!profile || slots.isPending) return undefined;

  return { slots: slots.data, todayWeekday: weekdayOf(profile.today) };
}
