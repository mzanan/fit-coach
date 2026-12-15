import { calendarDay } from "@/lib/validation";

export type WriteDay = { ok: true; day: string } | { ok: false; error: string };

export function resolveWriteDay(requested: unknown, today: string): WriteDay {
  if (requested == null) return { ok: true, day: today };
  if (
    typeof requested !== "string" ||
    !calendarDay.safeParse(requested).success
  ) {
    return {
      ok: false,
      error: `${String(requested)} is not a real day; use YYYY-MM-DD.`,
    };
  }
  if (requested > today) {
    return {
      ok: false,
      error: `${requested} has not happened yet; the latest day you can write to is ${today}.`,
    };
  }
  return { ok: true, day: requested };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function writeDayAccepted(input: unknown, today: string): boolean {
  return resolveWriteDay(splitWriteDay(input).day, today).ok;
}

export function pastDayOf(output: unknown): string | undefined {
  if (!isRecord(output)) return undefined;
  return typeof output.past_day === "string" ? output.past_day : undefined;
}

export function splitWriteDay(input: unknown): { day: unknown; rest: unknown } {
  if (!isRecord(input)) return { day: undefined, rest: input };
  const { day, ...rest } = input;
  return { day, rest };
}
