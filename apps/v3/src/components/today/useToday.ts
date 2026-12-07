"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useAccountReady } from "@/hooks/useAccountReady";
import { useEnsureDay } from "@/hooks/useEnsureDay";
import { useProfileView } from "@/hooks/useProfileView";
import { dayDeviations, weeklyStepsAverage } from "@/lib/dayClose";
import { resolveDay, weekStartOf } from "@/lib/todayDay";

export function useToday(dayParam: string | null) {
  const ready = useAccountReady();
  const view = useProfileView();
  const today = view?.today ?? null;
  const day = resolveDay(dayParam, today);
  useEnsureDay(today);

    const { data: dayData } = useQuery(api.today.get, ready && day ? { day } : "skip");
  const { data: catalog } = useQuery(api.catalog.list, ready && day ? {} : "skip");
  const { data: recents } = useQuery(api.meals.recent, ready && day ? {} : "skip");
  const { data: weekDays } = useQuery(
    api.days.range,
    ready && day ? { fromDay: weekStartOf(day), toDay: day } : "skip",
  );

  if (!view || !day || !dayData || !catalog || !recents || !weekDays) {
    return undefined;
  }

  return {
    day,
    today: view.today,
    cfg: view.dayConfig,
    dayData,
    catalog,
    recents,
    weeklyStepsAvg: weeklyStepsAverage(
      weekDays.map((row) => ({ steps: row.steps ?? null })),
    ),
    deviations: dayData.summary
      ? dayDeviations(dayData.summary, dayData.meals.length)
      : [],
  };
}
