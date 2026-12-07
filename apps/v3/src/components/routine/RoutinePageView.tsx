"use client";

import { RoutineScreen } from "@/components/routine/RoutineScreen";
import { RoutineSkeleton } from "@/components/routine/RoutineSkeleton";
import { useRoutinePageView } from "@/components/routine/useRoutinePageView";
import { Page } from "@/components/ui/Page";

export function RoutinePageView() {
  const view = useRoutinePageView();
  if (!view) return <RoutineSkeleton />;

  return (
    <Page title="Routine" description="Weekly split and progression targets">
      <RoutineScreen slots={view.slots} todayWeekday={view.todayWeekday} />
    </Page>
  );
}
