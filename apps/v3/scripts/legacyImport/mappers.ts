import type { ImportExercise, ImportRow } from "../../convex/legacyImport";
import type {
  AiEventRow,
  BodyMeasurementRow,
  BodyScanRow,
  CatalogAliasRow,
  CatalogComponentRow,
  CatalogItemRow,
  DayRow,
  FatigueLogRow,
  HealthEventRow,
  ImportFileRow,
  MealRow,
  MemoryFileRow,
  PendingItemRow,
  PlanRow,
  ProfileRow,
  PushSubscriptionRow,
  RoutineExerciseRow,
  RoutineSlotRow,
  RoutineVersionRow,
  UserRuleRow,
  WorkoutExerciseRow,
  WorkoutRow,
  WorkoutSetRow,
  WriteChangeRow,
} from "./rows";

export type Mapped<T> =
  { ok: true; row: T } | { ok: false; key: string; reason: string };

export function opt<T>(value: T | null | undefined): T | undefined {
  return value === null ? undefined : value;
}

export function ms(value: Date): number {
  return value.getTime();
}

export function optMs(value: Date | null): number | undefined {
  return value === null ? undefined : value.getTime();
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row)) ?? [];
    group.push(row);
    groups.set(keyOf(row), group);
  }
  return groups;
}

function bySortThenId<T extends { id: string }>(sortOf: (row: T) => number) {
  return (a: T, b: T) =>
    sortOf(a) - sortOf(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function mapProfile(row: ProfileRow): ImportRow<"profiles"> {
  return {
    sex: row.sex,
    birthYear: opt(row.birth_year),
    heightCm: opt(row.height_cm),
    timezone: row.timezone,
    dayCutoffHour: row.day_cutoff_hour,
    proteinTarget: opt(row.protein_target),
    fatMin: opt(row.fat_min),
    fatMax: opt(row.fat_max),
    fatFloor: opt(row.fat_floor),
    carbsGym: opt(row.carbs_gym),
    carbsRest: opt(row.carbs_rest),
    caloriesTarget: opt(row.calories_target),
    caloriesRest: opt(row.calories_rest),
    seededAt: optMs(row.seeded_at),
    aiProvider: opt(row.ai_provider),
    coachRules: opt(row.coach_rules),
    summaryRules: opt(row.summary_rules),
    diningMode: opt(row.dining_mode),
    chatLanguage: opt(row.chat_language),
    currentLocation: opt(row.current_location),
    createdAt: ms(row.created_at),
    updatedAt: ms(row.updated_at),
  };
}

export function mapCatalogItems(
  items: readonly CatalogItemRow[],
  components: readonly CatalogComponentRow[],
): ImportRow<"catalogItems">[] {
  const byItem = groupBy(components, (component) => component.item_id);
  return items.map((row) => ({
    legacyId: row.id,
    name: row.name,
    place: opt(row.place),
    proteinG: opt(row.protein_g),
    fatG: opt(row.fat_g),
    carbsG: opt(row.carbs_g),
    alcoholG: row.alcohol_g,
    fatQuality: opt(row.fat_quality),
    notes: opt(row.notes),
    isComposable: row.is_composable,
    archived: row.archived,
    delivery: row.delivery,
    dinnerOnly: row.dinner_only,
    company: opt(row.company),
    closedWeekdays: opt(row.closed_weekdays),
    autoDayType: opt(row.auto_day_type),
    autoCategory: opt(row.auto_category),
    components: [...(byItem.get(row.id) ?? [])]
      .sort(bySortThenId((component) => component.sort))
      .map((component) => ({
        key: component.id,
        name: component.name,
        groupName: component.group_name,
        sort: component.sort,
        proteinG: component.protein_g,
        fatG: component.fat_g,
        carbsG: component.carbs_g,
        alcoholG: component.alcohol_g,
        fatQuality: opt(component.fat_quality),
      })),
    createdAt: ms(row.created_at),
    updatedAt: ms(row.updated_at),
  }));
}

export function mapCatalogAlias(
  row: CatalogAliasRow,
): ImportRow<"catalogAliases"> {
  return {
    legacyId: row.id,
    itemLegacyId: row.item_id,
    aliasNorm: row.alias_norm,
    source: row.source,
    createdAt: ms(row.created_at),
  };
}

export function mapRoutineSlot(row: RoutineSlotRow): ImportRow<"routineSlots"> {
  return { legacyId: row.id, weekday: row.weekday, label: row.label };
}

export function mapRoutineExercise(
  row: RoutineExerciseRow,
): ImportRow<"routineExercises"> {
  return {
    legacyId: row.id,
    label: row.label,
    name: row.name,
    exerciseExternalId: opt(row.exercise_catalog_id),
    sort: row.sort,
    targetSets: row.target_sets,
    targetReps: row.target_reps,
    currentWeight: opt(row.current_weight),
    perSide: row.per_side,
    incrementKg: row.increment_kg,
    repsMax: opt(row.reps_max),
    targetSeconds: opt(row.target_seconds),
    restSeconds: opt(row.rest_seconds),
    targetRir: opt(row.target_rir),
    notes: opt(row.notes),
    active: row.active,
    createdAt: ms(row.created_at),
    updatedAt: ms(row.updated_at),
  };
}

export function mapRoutineVersion(
  row: RoutineVersionRow,
): ImportRow<"routineVersions"> {
  return {
    legacyId: row.id,
    effectiveFrom: opt(row.effective_from),
    endedOn: opt(row.ended_on),
    name: row.name,
    reason: opt(row.reason),
    reviewOn: opt(row.review_on),
    routine: row.routine,
    finalRoutine: opt(row.final_routine),
    createdAt: ms(row.created_at),
  };
}

export function mapPlan(row: PlanRow): ImportRow<"plans"> {
  return {
    legacyId: row.id,
    effectiveFrom: row.effective_from,
    phase: row.phase,
    kcalDelta: opt(row.kcal_delta),
    proteinTarget: row.protein_target,
    fatMin: row.fat_min,
    fatMax: row.fat_max,
    fatFloor: row.fat_floor,
    carbsGym: row.carbs_gym,
    carbsRest: row.carbs_rest,
    caloriesTarget: row.calories_target,
    caloriesRest: row.calories_rest,
    decision: row.decision,
    reason: row.reason,
    reviewOn: opt(row.review_on),
    createdAt: ms(row.created_at),
  };
}

export function mapDay(row: DayRow): ImportRow<"days"> {
  return {
    legacyId: row.id,
    logicalDay: row.logical_day,
    dayType: row.day_type,
    steps: opt(row.steps),
    notes: opt(row.notes),
    closedAt: optMs(row.closed_at),
    createdAt: ms(row.created_at),
  };
}

export function mapMeal(row: MealRow): ImportRow<"meals"> {
  return {
    legacyId: row.id,
    logicalDay: row.logical_day,
    category: row.category,
    name: row.name,
    place: opt(row.place),
    proteinG: row.protein_g,
    fatG: row.fat_g,
    carbsG: row.carbs_g,
    alcoholG: row.alcohol_g,
    fatQuality: opt(row.fat_quality),
    catalogItemLegacyId: opt(row.catalog_item_id),
    createdAt: ms(row.created_at),
  };
}

export const FIRST_EXERCISE_SORT = 0;
export const FIRST_SET_INDEX = 1;

export interface MappedWorkouts {
  workouts: ImportRow<"workouts">[];
  renumbered: { exercises: number; sets: number };
}

export function mapWorkouts(
  workouts: readonly WorkoutRow[],
  exercises: readonly WorkoutExerciseRow[],
  sets: readonly WorkoutSetRow[],
): MappedWorkouts {
  const exercisesByWorkout = groupBy(exercises, (row) => row.workout_id);
  const setsByExercise = groupBy(sets, (row) => row.exercise_id);
  const renumbered = { exercises: 0, sets: 0 };
  const toExercise = (
    row: WorkoutExerciseRow,
    position: number,
  ): ImportExercise => {
    const sort = FIRST_EXERCISE_SORT + position;
    if (sort !== row.sort) renumbered.exercises += 1;
    return {
      key: row.id,
      name: row.name,
      sort,
      notes: opt(row.notes),
      exerciseExternalId: opt(row.exercise_catalog_id),
      sets: [...(setsByExercise.get(row.id) ?? [])]
        .sort(bySortThenId((set) => set.set_index))
        .map((set, index) => {
          const setIndex = FIRST_SET_INDEX + index;
          if (setIndex !== set.set_index) renumbered.sets += 1;
          return {
            key: set.id,
            setIndex,
            reps: opt(set.reps),
            weight: opt(set.weight),
            perSide: set.per_side,
            isPr: set.is_pr,
          };
        }),
    };
  };
  const mapped = workouts.map((row) => ({
    legacyId: row.id,
    logicalDay: row.logical_day,
    label: opt(row.label),
    notes: opt(row.notes),
    exercises: [...(exercisesByWorkout.get(row.id) ?? [])]
      .sort(bySortThenId((exercise) => exercise.sort))
      .map(toExercise),
    createdAt: ms(row.created_at),
  }));
  return { workouts: mapped, renumbered };
}

export function mapBodyScan(row: BodyScanRow): ImportRow<"bodyScans"> {
  return {
    legacyId: row.id,
    takenAt: ms(row.taken_at),
    weightKg: opt(row.weight_kg),
    skeletalMuscleKg: opt(row.skeletal_muscle_kg),
    bodyFatKg: opt(row.body_fat_kg),
    bodyFatPct: opt(row.body_fat_pct),
    bmi: opt(row.bmi),
    visceralFatLevel: opt(row.visceral_fat_level),
    totalBodyWaterL: opt(row.total_body_water_l),
    bmrKcal: opt(row.bmr_kcal),
    inbodyScore: opt(row.inbody_score),
    device: opt(row.device),
    location: opt(row.location),
    memberId: opt(row.member_id),
    heightCm: opt(row.height_cm),
    age: opt(row.age),
    gender: opt(row.gender),
    bodyBalanceUpper: opt(row.body_balance_upper),
    bodyBalanceLower: opt(row.body_balance_lower),
    bodyBalanceUpperLower: opt(row.body_balance_upper_lower),
    proteinKg: opt(row.protein_kg),
    mineralsKg: opt(row.minerals_kg),
    boneMineralKg: opt(row.bone_mineral_kg),
    softLeanMassKg: opt(row.soft_lean_mass_kg),
    fatFreeMassKg: opt(row.fat_free_mass_kg),
    bodyCellMassKg: opt(row.body_cell_mass_kg),
    ecwRatio: opt(row.ecw_ratio),
    phaseAngle: opt(row.phase_angle),
    smi: opt(row.smi),
    visceralFatAreaCm2: opt(row.visceral_fat_area_cm2),
    waistCircumferenceCm: opt(row.waist_circumference_cm),
    waistHipRatio: opt(row.waist_hip_ratio),
    obesityDegreePct: opt(row.obesity_degree_pct),
    recommendedKcal: opt(row.recommended_kcal),
    targetWeightKg: opt(row.target_weight_kg),
    weightControlKg: opt(row.weight_control_kg),
    fatControlKg: opt(row.fat_control_kg),
    muscleControlKg: opt(row.muscle_control_kg),
    segmental: opt(row.segmental),
    notes: opt(row.notes),
    createdAt: ms(row.created_at),
  };
}

export function mapBodyMeasurement(
  row: BodyMeasurementRow,
): ImportRow<"bodyMeasurements"> {
  return {
    legacyId: row.id,
    type: row.type,
    value: opt(row.value),
    logicalDay: row.logical_day,
    createdAt: ms(row.created_at),
  };
}

export function mapFatigueLog(row: FatigueLogRow): ImportRow<"fatigueLogs"> {
  return {
    legacyId: row.id,
    logicalDay: row.logical_day,
    timeOfDay: row.time_of_day,
    score: opt(row.score),
    sleepHours: opt(row.sleep_hours),
    sleepLocation: opt(row.sleep_location),
    createdAt: ms(row.created_at),
  };
}

export function mapUserRule(row: UserRuleRow): ImportRow<"userRules"> {
  return {
    legacyId: row.id,
    key: row.key,
    value: row.value,
    active: row.active,
    createdAt: ms(row.set_at),
  };
}

export function mapHealthEvent(row: HealthEventRow): ImportRow<"healthEvents"> {
  return {
    legacyId: row.id,
    kind: row.kind,
    title: row.title,
    details: opt(row.details),
    startedOn: row.started_on,
    resolvedOn: opt(row.resolved_on),
    createdAt: ms(row.created_at),
    updatedAt: ms(row.updated_at),
  };
}

export function mapPendingItem(row: PendingItemRow): ImportRow<"pendingItems"> {
  return {
    legacyId: row.id,
    kind: row.kind,
    text: row.text,
    dueOn: opt(row.due_on),
    doneOn: opt(row.done_on),
    createdAt: ms(row.created_at),
    updatedAt: ms(row.updated_at),
  };
}

export function mapMemoryFile(row: MemoryFileRow): ImportRow<"memoryFiles"> {
  return {
    legacyId: row.id,
    path: row.path,
    content: row.content,
    createdAt: ms(row.created_at),
    updatedAt: ms(row.updated_at),
  };
}

export function mapPushSubscription(
  row: PushSubscriptionRow,
): ImportRow<"pushSubscriptions"> {
  return {
    legacyId: row.id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    createdAt: ms(row.created_at),
  };
}

export function mapAiEvent(row: AiEventRow): ImportRow<"aiEvents"> {
  return {
    legacyId: row.id,
    provider: opt(row.provider),
    model: opt(row.model),
    kind: row.kind,
    detail: opt(row.detail),
    createdAt: ms(row.created_at),
  };
}

const IMPORT_STATUSES = ["processing", "done", "error"] as const;
const WRITE_OPS = ["insert", "update", "delete"] as const;

function oneOf<T extends string>(
  allowed: readonly T[],
  value: string,
): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

export function mapImportFile(
  row: ImportFileRow,
): Mapped<ImportRow<"importFiles">> {
  const status = oneOf(IMPORT_STATUSES, row.status);
  if (!status)
    return { ok: false, key: row.id, reason: `Unknown status ${row.status}` };
  return {
    ok: true,
    row: {
      legacyId: row.id,
      name: row.name,
      status,
      chunkIndex: row.chunk_index,
      chunkTotal: row.chunk_total,
      error: opt(row.error),
      textHash: opt(row.text_hash),
      result: opt(row.result),
      createdAt: ms(row.created_at),
      startedAt: ms(row.started_at),
      updatedAt: ms(row.updated_at),
    },
  };
}

export function mapWriteChange(
  row: WriteChangeRow,
): Mapped<ImportRow<"writeChanges">> {
  const op = oneOf(WRITE_OPS, row.op);
  if (!op) return { ok: false, key: row.id, reason: `Unknown op ${row.op}` };
  return {
    ok: true,
    row: {
      legacyId: row.id,
      legacySource: row.source,
      table: row.table_name,
      op,
      docId: row.row_id ?? "",
      before: opt(row.before),
      after: opt(row.after),
      createdAt: ms(row.created_at),
    },
  };
}
