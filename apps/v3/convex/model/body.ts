import type { WithoutSystemFields } from "convex/server";
import type { ImportedScanInput, ScanInput } from "@/lib/bodyInputs";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { isLive } from "./tombstones";
import { daysBetween } from "@/lib/dates";

type ScanFields = Omit<
  WithoutSystemFields<Doc<"bodyScans">>,
  "userId" | "createdAt" | "takenAt" | "legacyId" | "deletedAt"
>;

function optional<T>(value: T | null | undefined): T | undefined {
  return value ?? undefined;
}

export function scanFieldsOf(scan: Omit<ScanInput, "taken_at">): ScanFields {
  return {
    device: optional(scan.device),
    location: optional(scan.location),
    memberId: optional(scan.member_id),
    gender: optional(scan.gender),
    bodyBalanceUpper: optional(scan.body_balance_upper),
    bodyBalanceLower: optional(scan.body_balance_lower),
    bodyBalanceUpperLower: optional(scan.body_balance_upper_lower),
    heightCm: optional(scan.height_cm),
    age: optional(scan.age),
    weightKg: optional(scan.weight_kg),
    skeletalMuscleKg: optional(scan.skeletal_muscle_kg),
    bodyFatKg: optional(scan.body_fat_kg),
    bodyFatPct: optional(scan.body_fat_pct),
    bmi: optional(scan.bmi),
    visceralFatLevel: optional(scan.visceral_fat_level),
    totalBodyWaterL: optional(scan.total_body_water_l),
    bmrKcal: optional(scan.bmr_kcal),
    inbodyScore: optional(scan.inbody_score),
    proteinKg: optional(scan.protein_kg),
    mineralsKg: optional(scan.minerals_kg),
    boneMineralKg: optional(scan.bone_mineral_kg),
    softLeanMassKg: optional(scan.soft_lean_mass_kg),
    fatFreeMassKg: optional(scan.fat_free_mass_kg),
    bodyCellMassKg: optional(scan.body_cell_mass_kg),
    ecwRatio: optional(scan.ecw_ratio),
    phaseAngle: optional(scan.phase_angle),
    smi: optional(scan.smi),
    visceralFatAreaCm2: optional(scan.visceral_fat_area_cm2),
    waistCircumferenceCm: optional(scan.waist_circumference_cm),
    waistHipRatio: optional(scan.waist_hip_ratio),
    obesityDegreePct: optional(scan.obesity_degree_pct),
    recommendedKcal: optional(scan.recommended_kcal),
    targetWeightKg: optional(scan.target_weight_kg),
    weightControlKg: optional(scan.weight_control_kg),
    fatControlKg: optional(scan.fat_control_kg),
    muscleControlKg: optional(scan.muscle_control_kg),
    segmental: optional(scan.segmental),
    notes: optional(scan.notes),
  };
}

export function importedScanFieldsOf(
  scan: Omit<ImportedScanInput, "taken_at">,
): ScanFields {
  return {
    weightKg: optional(scan.weight_kg),
    skeletalMuscleKg: optional(scan.skeletal_muscle_kg),
    bodyFatKg: optional(scan.body_fat_kg),
    bodyFatPct: optional(scan.body_fat_pct),
    bmi: optional(scan.bmi),
    visceralFatLevel: optional(scan.visceral_fat_level),
    bmrKcal: optional(scan.bmr_kcal),
    inbodyScore: optional(scan.inbody_score),
    waistCircumferenceCm: optional(scan.waist_circumference_cm),
    heightCm: optional(scan.height_cm),
  };
}

function newestFirst(a: Doc<"bodyScans">, b: Doc<"bodyScans">): number {
  return b.takenAt - a.takenAt || b.createdAt - a.createdAt;
}

export async function recentScanDocs(
  ctx: QueryCtx,
  userId: Id<"users">,
  limit: number,
): Promise<Doc<"bodyScans">[]> {
  const scans: Doc<"bodyScans">[] = [];
  for await (const scan of ctx.db
    .query("bodyScans")
    .withIndex("by_user_taken", (q) => q.eq("userId", userId))
    .order("desc")) {
    if (!isLive(scan)) continue;
    if (
      scans.length >= limit &&
      scan.takenAt < scans[scans.length - 1].takenAt
    ) {
      break;
    }
    scans.push(scan);
  }
  return scans.sort(newestFirst).slice(0, limit);
}

export async function scanAt(
  ctx: QueryCtx,
  userId: Id<"users">,
  takenAt: number,
): Promise<Doc<"bodyScans"> | null> {
  const scans = await ctx.db
    .query("bodyScans")
    .withIndex("by_user_taken", (q) =>
      q.eq("userId", userId).eq("takenAt", takenAt),
    )
    .collect();
  return scans.filter((scan) => isLive(scan)).sort(newestFirst)[0] ?? null;
}

export interface LatestMeasurement {
  value: number | null;
  logicalDay: string;
}

export async function latestMeasurement(
  ctx: QueryCtx,
  userId: Id<"users">,
  type: string,
  onOrBefore?: string,
): Promise<LatestMeasurement | null> {
  let latest: Doc<"bodyMeasurements"> | null = null;
  for await (const row of ctx.db
    .query("bodyMeasurements")
    .withIndex("by_user_type_day", (q) => {
      const ofType = q.eq("userId", userId).eq("type", type);
      return onOrBefore === undefined
        ? ofType
        : ofType.lte("logicalDay", onOrBefore);
    })
    .order("desc")) {
    if (!isLive(row)) continue;
    if (latest && row.logicalDay < latest.logicalDay) break;
    if (!latest || row.createdAt > latest.createdAt) latest = row;
  }
  return latest
    ? { value: latest.value ?? null, logicalDay: latest.logicalDay }
    : null;
}

export async function fatigueAverageSince(
  ctx: QueryCtx,
  userId: Id<"users">,
  sinceDay: string,
): Promise<{ average: number; count: number } | null> {
  const rows = await ctx.db
    .query("fatigueLogs")
    .withIndex("by_user_day_time", (q) =>
      q.eq("userId", userId).gte("logicalDay", sinceDay),
    )
    .collect();
  const scores = rows.flatMap((row) =>
    isLive(row) && row.score !== undefined ? [row.score] : [],
  );
  if (!scores.length) return null;
  return {
    average: scores.reduce((sum, score) => sum + score, 0) / scores.length,
    count: scores.length,
  };
}

async function closestValued(
  ctx: QueryCtx,
  userId: Id<"users">,
  type: string,
  day: string,
  side: "onOrBefore" | "after",
): Promise<{ value: number; logicalDay: string; createdAt: number } | null> {
  let found: { value: number; logicalDay: string; createdAt: number } | null =
    null;
  for await (const row of ctx.db
    .query("bodyMeasurements")
    .withIndex("by_user_type_day", (q) => {
      const ofType = q.eq("userId", userId).eq("type", type);
      return side === "onOrBefore"
        ? ofType.lte("logicalDay", day)
        : ofType.gt("logicalDay", day);
    })
    .order(side === "onOrBefore" ? "desc" : "asc")) {
    if (!isLive(row) || row.value == null) continue;
    if (found && row.logicalDay !== found.logicalDay) break;
    if (!found || row.createdAt > found.createdAt) {
      found = {
        value: row.value,
        logicalDay: row.logicalDay,
        createdAt: row.createdAt,
      };
    }
  }
  return found;
}

export async function nearestMeasurement(
  ctx: QueryCtx,
  userId: Id<"users">,
  type: string,
  day: string,
): Promise<LatestMeasurement | null> {
  const [before, after] = await Promise.all([
    closestValued(ctx, userId, type, day, "onOrBefore"),
    closestValued(ctx, userId, type, day, "after"),
  ]);
  const nearest =
    before && after
      ? daysBetween(before.logicalDay, day) <=
        daysBetween(day, after.logicalDay)
        ? before
        : after
      : (before ?? after);
  return nearest
    ? { value: nearest.value, logicalDay: nearest.logicalDay }
    : null;
}
