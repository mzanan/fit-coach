import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type BodyOverview = FunctionReturnType<typeof api.bodyScans.overview>;
export type ScanDelta = NonNullable<BodyOverview["delta"]>;
export type PeriodAdherence = BodyOverview["adherence"];
export type DailyIntake = BodyOverview["daily"][number];
export type MeasurementEntry = FunctionReturnType<
  typeof api.bodyMeasurements.list
>[number];
