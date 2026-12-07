"use client";

import { AddMeal } from "@/components/today/AddMeal";
import { CloseDay } from "@/components/today/CloseDay";
import { DayNav } from "@/components/today/DayNav";
import { MacroOverview } from "@/components/today/MacroOverview";
import { MealList } from "@/components/today/MealList";
import { TargetsEmptyState } from "@/components/today/TargetsEmptyState";
import { TodaySkeleton } from "@/components/today/TodaySkeleton";
import { useToday } from "@/components/today/useToday";
import { Page } from "@/components/ui/Page";
import { SectionHeader } from "@/components/ui/SectionHeader";

export function TodayView({ dayParam }: { dayParam: string | null }) {
  const state = useToday(dayParam);

  if (!state) return <TodaySkeleton />;

  const { day, today, cfg, dayData, catalog, recents, weeklyStepsAvg, deviations } =
    state;

  return (
    <Page fab>
      <DayNav day={day} today={today} isGymDay={dayData.isGymDay} />
      {dayData.summary && dayData.targets ? (
        <MacroOverview summary={dayData.summary} targets={dayData.targets} />
      ) : (
        <TargetsEmptyState />
      )}
      <div>
        <SectionHeader
          title="Meals"
          className="hidden md:flex"
          action={
            <AddMeal
              catalog={catalog}
              recents={recents}
              day={day}
              today={today}
              cfg={cfg}
              isGymDay={dayData.isGymDay}
              variant="inline"
            />
          }
        />
        <MealList meals={dayData.meals} />
      </div>
      <CloseDay
        day={day}
        dayRow={dayData.dayRow}
        weeklyStepsAvg={weeklyStepsAvg}
        deviations={deviations}
      />
      <AddMeal
        catalog={catalog}
        recents={recents}
        day={day}
        today={today}
        cfg={cfg}
        isGymDay={dayData.isGymDay}
        variant="fab"
      />
    </Page>
  );
}
