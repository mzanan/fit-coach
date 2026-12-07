import type { ScanInput } from "@/lib/bodyInputs";
import type { Segmental } from "@/lib/constants";
import { countFields } from "@/lib/inbody/extraction";
import { verifyScan } from "@/lib/inbodyChecks";
import type { SavedScan } from "@/types/inbody";

export function checksPassedOf(
  scan: ScanInput,
  segmental: Segmental | null,
): number {
  return verifyScan(
    scan as unknown as Record<string, number | null | undefined>,
    segmental,
  ).passed.length;
}

export function savedScanOf(scan: ScanInput, checksPassed: number): SavedScan {
  return {
    takenAt: scan.taken_at,
    fieldCount: countFields(scan),
    checksPassed,
    weightKg: scan.weight_kg,
    bodyFatPct: scan.body_fat_pct,
    skeletalMuscleKg: scan.skeletal_muscle_kg,
    inbodyScore: scan.inbody_score,
  };
}
