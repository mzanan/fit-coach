import { daysSinceMonday, shiftDay } from "@/lib/dates";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveDay(
  dayParam: string | null,
  today: string | null,
): string | null {
  if (dayParam && DAY_RE.test(dayParam)) return dayParam;
  return today;
}

export function weekStartOf(day: string): string {
  return shiftDay(day, -daysSinceMonday(day));
}
