import type { ColumnPoint } from "@/components/ui/ColumnChart";
import { shortDay } from "@/lib/dates";
import type { MeasurementEntry } from "@/types/body";

export function toColumnPoints(
  entries: MeasurementEntry[],
  type: string,
): ColumnPoint[] {
  return entries
    .filter((entry) => entry.type === type)
    .slice()
    .sort((a, b) => a.logicalDay.localeCompare(b.logicalDay))
    .map((entry) => ({
      label: shortDay(entry.logicalDay),
      value: entry.value,
    }));
}

export function mergeMeasurementEntries(
  ...lists: MeasurementEntry[][]
): MeasurementEntry[] {
  return lists
    .flat()
    .sort((a, b) => b.logicalDay.localeCompare(a.logicalDay));
}
