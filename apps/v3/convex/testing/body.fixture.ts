import { dayConfig, shiftDay, todayLogicalDay } from "@/lib/dates";
import type { ScanInput } from "@/lib/bodyInputs";
import type { Id } from "../_generated/dataModel";
import type { Harness } from "./harness.fixture";
import { ownedFixtures } from "./tables.fixture";

export function todayOfDefaults(): string {
  return todayLogicalDay(
    dayConfig({ timezone: "Asia/Ho_Chi_Minh", day_cutoff_hour: 4 }),
  );
}

export function daysAgo(days: number): string {
  return shiftDay(todayOfDefaults(), -days);
}

export function scanInputOf(
  takenAt: string,
  weightKg: number | null = 75,
): ScanInput {
  return {
    taken_at: takenAt,
    device: "InBody 570",
    location: null,
    member_id: null,
    gender: null,
    body_balance_upper: null,
    body_balance_lower: null,
    body_balance_upper_lower: null,
    height_cm: 175,
    age: null,
    weight_kg: weightKg,
    skeletal_muscle_kg: 33,
    body_fat_kg: 15,
    body_fat_pct: 20,
    bmi: null,
    visceral_fat_level: null,
    total_body_water_l: null,
    bmr_kcal: null,
    inbody_score: 80,
    protein_kg: null,
    minerals_kg: null,
    bone_mineral_kg: null,
    soft_lean_mass_kg: null,
    fat_free_mass_kg: null,
    body_cell_mass_kg: null,
    ecw_ratio: null,
    phase_angle: null,
    smi: null,
    visceral_fat_area_cm2: null,
    waist_circumference_cm: null,
    waist_hip_ratio: null,
    obesity_degree_pct: null,
    recommended_kcal: null,
    target_weight_kg: null,
    weight_control_kg: null,
    fat_control_kg: null,
    muscle_control_kg: null,
    segmental: null,
    notes: null,
  };
}

export async function insertMeal(
  h: Harness,
  userId: Id<"users">,
  logicalDay: string,
  proteinG = 30,
): Promise<void> {
  await h.t.run(async (ctx) => {
    await ctx.db.insert("meals", {
      ...ownedFixtures.meals({ userId }),
      logicalDay,
      proteinG,
    });
  });
}

export async function insertWorkout(
  h: Harness,
  userId: Id<"users">,
  logicalDay: string,
): Promise<void> {
  await h.t.run(async (ctx) => {
    await ctx.db.insert("workouts", {
      ...ownedFixtures.workouts({ userId }),
      logicalDay,
    });
  });
}

export async function insertScanAt(
  h: Harness,
  userId: Id<"users">,
  takenAt: number,
  weightKg: number,
): Promise<Id<"bodyScans">> {
  return await h.t.run(async (ctx) =>
    ctx.db.insert("bodyScans", {
      ...ownedFixtures.bodyScans({ userId }),
      takenAt,
      weightKg,
    }),
  );
}
