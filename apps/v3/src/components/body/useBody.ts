"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useAccountReady } from "@/hooks/useAccountReady";
import { useProfileView } from "@/hooks/useProfileView";
import { mergeMeasurementEntries } from "@/lib/measurementChart";

const MEASUREMENTS_HISTORY_LIMIT = 20;

export function useBody() {
  const ready = useAccountReady();
  const view = useProfileView();
  const args = ready && view ? { today: view.today } : "skip";
  const { data: overview } = useQuery(api.bodyScans.overview, args);
  const { data: reminders } = useQuery(api.reminders.upcoming, args);
  const listArgs = (type: string) =>
    ready ? { type, limit: MEASUREMENTS_HISTORY_LIMIT } : "skip";
  const { data: waist } = useQuery(
    api.bodyMeasurements.list,
    listArgs("waist"),
  );
  const { data: weight } = useQuery(
    api.bodyMeasurements.list,
    listArgs("weight"),
  );

  if (!view || !overview || !reminders || !waist || !weight) return undefined;
  return {
    view,
    overview,
    reminders,
    measurements: mergeMeasurementEntries(waist, weight),
  };
}
