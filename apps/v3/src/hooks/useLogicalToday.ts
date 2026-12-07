"use client";

import { useEffect, useState } from "react";

import { todayLogicalDay, type DayConfig } from "@/lib/dates";

const REFRESH_MS = 60_000;

export function useLogicalToday(cfg: DayConfig | undefined): string | null {
  const [today, setToday] = useState<string | null>(null);
  const timezone = cfg?.timezone;
  const cutoffHour = cfg?.cutoffHour;

  useEffect(() => {
    if (timezone === undefined || cutoffHour === undefined) return;
    const refresh = () => setToday(todayLogicalDay({ timezone, cutoffHour }));
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [timezone, cutoffHour]);

  return today;
}
