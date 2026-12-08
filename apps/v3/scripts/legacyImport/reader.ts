import { Client } from "pg";
import {
  type LegacyColumns,
  quote,
  type Relation,
  resolveRelation,
} from "./legacyShape";
import type {
  AiEventRow,
  BodyMeasurementRow,
  BodyScanRow,
  CatalogAliasRow,
  CatalogComponentRow,
  CatalogItemRow,
  CoachMessageRow,
  DayRow,
  FatigueLogRow,
  HealthEventRow,
  ImportFileRow,
  LegacyUserRow,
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

export interface SourceTable<Row> {
  table: string;
  columns: readonly string[];
  orderBy: string;
  readonly row?: Row;
}

function source<Row>(
  table: string,
  columns: Record<keyof Row & string, true>,
  orderBy = "id",
): SourceTable<Row> {
  return { table, columns: Object.keys(columns), orderBy };
}

export const SOURCES = {
  profiles: source<ProfileRow>(
    "profiles",
    {
      user_id: true,
      sex: true,
      birth_year: true,
      height_cm: true,
      timezone: true,
      day_cutoff_hour: true,
      protein_target: true,
      fat_min: true,
      fat_max: true,
      fat_floor: true,
      carbs_gym: true,
      carbs_rest: true,
      calories_target: true,
      calories_rest: true,
      seeded_at: true,
      ai_provider: true,
      coach_rules: true,
      summary_rules: true,
      dining_mode: true,
      chat_language: true,
      current_location: true,
      created_at: true,
      updated_at: true,
    },
    "user_id",
  ),
  catalogItems: source<CatalogItemRow>("catalog_items", {
    id: true,
    user_id: true,
    name: true,
    place: true,
    protein_g: true,
    fat_g: true,
    carbs_g: true,
    alcohol_g: true,
    fat_quality: true,
    notes: true,
    is_composable: true,
    archived: true,
    delivery: true,
    dinner_only: true,
    company: true,
    closed_weekdays: true,
    auto_day_type: true,
    auto_category: true,
    created_at: true,
    updated_at: true,
  }),
  catalogComponents: source<CatalogComponentRow>("catalog_components", {
    id: true,
    item_id: true,
    user_id: true,
    name: true,
    group_name: true,
    protein_g: true,
    fat_g: true,
    carbs_g: true,
    alcohol_g: true,
    fat_quality: true,
    sort: true,
  }),
  catalogAliases: source<CatalogAliasRow>("catalog_aliases", {
    id: true,
    user_id: true,
    item_id: true,
    alias_norm: true,
    source: true,
    created_at: true,
  }),
  routineSlots: source<RoutineSlotRow>("routine_slots", {
    id: true,
    user_id: true,
    weekday: true,
    label: true,
  }),
  routineExercises: source<RoutineExerciseRow>("routine_exercises", {
    id: true,
    user_id: true,
    label: true,
    name: true,
    exercise_catalog_id: true,
    sort: true,
    target_sets: true,
    target_reps: true,
    current_weight: true,
    per_side: true,
    increment_kg: true,
    reps_max: true,
    target_seconds: true,
    rest_seconds: true,
    target_rir: true,
    notes: true,
    active: true,
    created_at: true,
    updated_at: true,
  }),
  routineVersions: source<RoutineVersionRow>("routine_versions", {
    id: true,
    user_id: true,
    effective_from: true,
    ended_on: true,
    name: true,
    reason: true,
    review_on: true,
    routine: true,
    final_routine: true,
    created_at: true,
  }),
  plans: source<PlanRow>("plans", {
    id: true,
    user_id: true,
    effective_from: true,
    phase: true,
    kcal_delta: true,
    protein_target: true,
    fat_min: true,
    fat_max: true,
    fat_floor: true,
    carbs_gym: true,
    carbs_rest: true,
    calories_target: true,
    calories_rest: true,
    decision: true,
    reason: true,
    review_on: true,
    created_at: true,
  }),
  days: source<DayRow>("days", {
    id: true,
    user_id: true,
    logical_day: true,
    day_type: true,
    steps: true,
    notes: true,
    closed_at: true,
    created_at: true,
  }),
  meals: source<MealRow>("meals", {
    id: true,
    user_id: true,
    logical_day: true,
    category: true,
    name: true,
    place: true,
    protein_g: true,
    fat_g: true,
    carbs_g: true,
    alcohol_g: true,
    fat_quality: true,
    catalog_item_id: true,
    created_at: true,
  }),
  workouts: source<WorkoutRow>("workouts", {
    id: true,
    user_id: true,
    logical_day: true,
    label: true,
    notes: true,
    created_at: true,
  }),
  workoutExercises: source<WorkoutExerciseRow>("workout_exercises", {
    id: true,
    workout_id: true,
    user_id: true,
    name: true,
    sort: true,
    notes: true,
    exercise_catalog_id: true,
  }),
  workoutSets: source<WorkoutSetRow>("workout_sets", {
    id: true,
    exercise_id: true,
    user_id: true,
    set_index: true,
    reps: true,
    weight: true,
    per_side: true,
    is_pr: true,
  }),
  bodyScans: source<BodyScanRow>("body_scans", {
    id: true,
    user_id: true,
    taken_at: true,
    weight_kg: true,
    skeletal_muscle_kg: true,
    body_fat_kg: true,
    body_fat_pct: true,
    bmi: true,
    visceral_fat_level: true,
    total_body_water_l: true,
    bmr_kcal: true,
    inbody_score: true,
    device: true,
    location: true,
    member_id: true,
    height_cm: true,
    age: true,
    gender: true,
    body_balance_upper: true,
    body_balance_lower: true,
    body_balance_upper_lower: true,
    protein_kg: true,
    minerals_kg: true,
    bone_mineral_kg: true,
    soft_lean_mass_kg: true,
    fat_free_mass_kg: true,
    body_cell_mass_kg: true,
    ecw_ratio: true,
    phase_angle: true,
    smi: true,
    visceral_fat_area_cm2: true,
    waist_circumference_cm: true,
    waist_hip_ratio: true,
    obesity_degree_pct: true,
    recommended_kcal: true,
    target_weight_kg: true,
    weight_control_kg: true,
    fat_control_kg: true,
    muscle_control_kg: true,
    segmental: true,
    notes: true,
    created_at: true,
  }),
  bodyMeasurements: source<BodyMeasurementRow>("body_measurements", {
    id: true,
    user_id: true,
    type: true,
    value: true,
    logical_day: true,
    created_at: true,
  }),
  fatigueLogs: source<FatigueLogRow>("fatigue_logs", {
    id: true,
    user_id: true,
    logical_day: true,
    time_of_day: true,
    score: true,
    sleep_hours: true,
    sleep_location: true,
    created_at: true,
  }),
  userRules: source<UserRuleRow>("user_rules", {
    id: true,
    user_id: true,
    key: true,
    value: true,
    set_at: true,
    active: true,
  }),
  healthEvents: source<HealthEventRow>("health_events", {
    id: true,
    user_id: true,
    kind: true,
    title: true,
    details: true,
    started_on: true,
    resolved_on: true,
    created_at: true,
    updated_at: true,
  }),
  pendingItems: source<PendingItemRow>("pending_items", {
    id: true,
    user_id: true,
    kind: true,
    text: true,
    due_on: true,
    done_on: true,
    created_at: true,
    updated_at: true,
  }),
  memoryFiles: source<MemoryFileRow>("memory_files", {
    id: true,
    user_id: true,
    path: true,
    content: true,
    created_at: true,
    updated_at: true,
  }),
  pushSubscriptions: source<PushSubscriptionRow>("push_subscriptions", {
    id: true,
    user_id: true,
    endpoint: true,
    p256dh: true,
    auth: true,
    created_at: true,
  }),
  aiEvents: source<AiEventRow>("ai_events", {
    id: true,
    user_id: true,
    provider: true,
    model: true,
    kind: true,
    detail: true,
    created_at: true,
  }),
  importFiles: source<ImportFileRow>("import_files", {
    id: true,
    user_id: true,
    name: true,
    status: true,
    chunk_index: true,
    chunk_total: true,
    error: true,
    text_hash: true,
    result: true,
    created_at: true,
    started_at: true,
    updated_at: true,
  }),
  writeChanges: source<WriteChangeRow>("write_changes", {
    id: true,
    user_id: true,
    source: true,
    table_name: true,
    op: true,
    row_id: true,
    before: true,
    after: true,
    created_at: true,
  }),
  coachMessages: source<CoachMessageRow>(
    "coach_messages",
    {
      id: true,
      user_id: true,
      role: true,
      content: true,
      generated: true,
      status: true,
      tool_parts: true,
      created_at: true,
    },
    "created_at",
  ),
};

function selectFrom(
  relation: Extract<Relation, { kind: "table" }>,
  where: string,
): string {
  return `SELECT ${relation.columns.join(", ")} FROM ${relation.sql} WHERE ${where}`;
}

export interface LegacyReader {
  findUser(email: string): Promise<LegacyUserRow[]>;
  scope(userId: string): void;
  all<Row>(spec: SourceTable<Row>, userId: string): Promise<Row[]>;
  pages<Row>(
    spec: SourceTable<Row>,
    userId: string,
    pageSize: number,
  ): AsyncGenerator<Row[]>;
  ids(spec: SourceTable<unknown>, userId: string): Promise<string[]>;
  count(spec: SourceTable<unknown>, userId: string): Promise<number>;
  query<Row>(text: string, values: unknown[]): Promise<Row[]>;
  close(): Promise<void>;
}

type Query = <Row>(text: string, values: unknown[]) => Promise<Row[]>;

async function readLegacyColumns(query: Query): Promise<LegacyColumns> {
  const rows = await query<{ table: string; column: string }>(
    `SELECT "table_name" AS "table", "column_name" AS "column"
    FROM information_schema.columns WHERE "table_schema" = 'public'`,
    [],
  );
  const columns = new Map<string, Set<string>>();
  for (const { table, column } of rows) {
    const set = columns.get(table) ?? new Set<string>();
    set.add(column);
    columns.set(table, set);
  }
  return columns;
}

export async function openLegacyReader(url: string): Promise<LegacyReader> {
  const client = new Client({ connectionString: url });
  await client.connect();
  let scopedUserId: string | null = null;
  const query: Query = async <Row>(text: string, values: unknown[]) => {
    await client.query("BEGIN READ ONLY");
    try {
      if (scopedUserId !== null) {
        await client.query(`SELECT set_config('app.user_id', $1, true)`, [
          scopedUserId,
        ]);
      }
      const { rows } = await client.query(text, values);
      await client.query("COMMIT");
      return rows as Row[];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  };
  const legacy = await readLegacyColumns(query);
  const relations = new Map(
    Object.values(SOURCES).map((spec) => [
      spec.table,
      resolveRelation(spec, legacy),
    ]),
  );
  const relationOf = (spec: SourceTable<unknown>) =>
    relations.get(spec.table) ?? resolveRelation(spec, legacy);
  return {
    findUser: (email) =>
      query<LegacyUserRow>(
        `SELECT "id", "email" FROM "user" WHERE lower("email") = lower($1)`,
        [email.trim()],
      ),
    scope(userId) {
      scopedUserId = userId;
    },
    async all<Row>(spec: SourceTable<Row>, userId: string) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return [];
      return query<Row>(
        `${selectFrom(relation, `"user_id" = $1`)} ORDER BY ${quote(spec.orderBy)}`,
        [userId],
      );
    },
    async *pages<Row>(
      spec: SourceTable<Row>,
      userId: string,
      pageSize: number,
    ) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return;
      let cursor: string | null = null;
      for (;;) {
        const where: string =
          cursor === null ? `"user_id" = $1` : `"user_id" = $1 AND "id" > $3`;
        const rows: Row[] = await query<Row>(
          `${selectFrom(relation, where)} ORDER BY "id" LIMIT $2`,
          cursor === null ? [userId, pageSize] : [userId, pageSize, cursor],
        );
        if (!rows.length) return;
        yield rows;
        if (rows.length < pageSize) return;
        cursor = String((rows[rows.length - 1] as { id?: unknown }).id);
      }
    },
    async ids(spec, userId) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return [];
      const rows = await query<{ id: string }>(
        `SELECT "id"::text AS "id" FROM ${relation.sql} WHERE "user_id" = $1`,
        [userId],
      );
      return rows.map((row) => row.id);
    },
    async count(spec, userId) {
      const relation = relationOf(spec);
      if (relation.kind === "empty") return 0;
      const [row] = await query<{ n: number }>(
        `SELECT count(*)::int AS "n" FROM ${relation.sql} WHERE "user_id" = $1`,
        [userId],
      );
      return row.n;
    },
    query,
    close: () => client.end(),
  };
}
