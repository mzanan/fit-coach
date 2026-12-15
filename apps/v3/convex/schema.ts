import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  COACH_JOB_STATES,
  REPLY_QUEUE_NAMES,
  REPLY_QUEUE_SETTINGS,
} from "@/lib/ai/replyQueue";

const owned = {
  userId: v.id("users"),
  createdAt: v.number(),
  legacyId: v.optional(v.string()),
};

const tombstone = {
  deletedAt: v.optional(v.number()),
};

const macros = {
  proteinG: v.number(),
  fatG: v.number(),
  carbsG: v.number(),
  alcoholG: v.number(),
  fatQuality: v.optional(v.string()),
};

export const writeSource = v.union(
  v.literal("app"),
  v.literal("coach"),
  v.literal("mcp"),
  v.literal("cron"),
  v.literal("workflow"),
  v.literal("legacy"),
);

export const writeOp = v.union(
  v.literal("insert"),
  v.literal("update"),
  v.literal("delete"),
);

export const replyQueue = v.union(
  ...REPLY_QUEUE_NAMES.map((name) => v.literal(name)),
);

export const replyQueueSetting = v.union(
  ...REPLY_QUEUE_SETTINGS.map((setting) => v.literal(setting)),
);

export const coachJobKind = v.union(v.literal("prompt"), v.literal("approval"));

export const coachJobState = v.union(
  ...COACH_JOB_STATES.map((state) => v.literal(state)),
);

const catalogComponent = v.object({
  key: v.string(),
  name: v.string(),
  groupName: v.string(),
  sort: v.number(),
  ...macros,
});

const workoutSet = v.object({
  key: v.string(),
  setIndex: v.number(),
  reps: v.optional(v.number()),
  weight: v.optional(v.number()),
  perSide: v.boolean(),
  isPr: v.boolean(),
});

const workoutExercise = v.object({
  key: v.string(),
  name: v.string(),
  sort: v.number(),
  notes: v.optional(v.string()),
  exerciseCatalogId: v.optional(v.id("exerciseCatalog")),
  sets: v.array(workoutSet),
});

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    createdAt: v.number(),
    analyticsConsent: v.optional(v.boolean()),
    coachQueue: v.optional(replyQueueSetting),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_clerk_id", ["clerkId"])
    .index("by_email", ["email"]),

  uploads: defineTable({
    userId: v.id("users"),
    storageId: v.id("_storage"),
  })
    .index("by_user", ["userId"])
    .index("by_storage", ["storageId"]),

  probe: defineTable({
    userId: v.id("users"),
    label: v.string(),
  }).index("by_user", ["userId"]),

  profiles: defineTable({
    userId: v.id("users"),
    sex: v.optional(v.string()),
    birthYear: v.optional(v.number()),
    heightCm: v.optional(v.number()),
    timezone: v.optional(v.string()),
    dayCutoffHour: v.number(),
    proteinTarget: v.optional(v.number()),
    fatMin: v.optional(v.number()),
    fatMax: v.optional(v.number()),
    fatFloor: v.optional(v.number()),
    carbsGym: v.optional(v.number()),
    carbsRest: v.optional(v.number()),
    caloriesTarget: v.optional(v.number()),
    caloriesRest: v.optional(v.number()),
    seededAt: v.optional(v.number()),
    aiProvider: v.optional(v.string()),
    coachRules: v.optional(v.string()),
    summaryRules: v.optional(v.string()),
    diningMode: v.optional(v.string()),
    chatLanguage: v.optional(v.string()),
    currentLocation: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    ...tombstone,
  }).index("by_user", ["userId"]),

  catalogItems: defineTable({
    ...owned,
    ...tombstone,
    name: v.string(),
    place: v.optional(v.string()),
    proteinG: v.optional(v.number()),
    fatG: v.optional(v.number()),
    carbsG: v.optional(v.number()),
    alcoholG: v.number(),
    fatQuality: v.optional(v.string()),
    notes: v.optional(v.string()),
    isComposable: v.boolean(),
    archived: v.boolean(),
    delivery: v.boolean(),
    dinnerOnly: v.boolean(),
    company: v.optional(v.string()),
    closedWeekdays: v.optional(v.string()),
    autoDayType: v.optional(v.string()),
    autoCategory: v.optional(v.string()),
    components: v.array(catalogComponent),
    timesLogged: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user_archived", ["userId", "archived"])
    .index("by_legacyId", ["legacyId"]),

  catalogAliases: defineTable({
    ...owned,
    ...tombstone,
    itemId: v.id("catalogItems"),
    aliasNorm: v.string(),
    source: v.string(),
  })
    .index("by_user_alias", ["userId", "aliasNorm"])
    .index("by_legacyId", ["legacyId"]),

  days: defineTable({
    ...owned,
    ...tombstone,
    logicalDay: v.string(),
    dayType: v.string(),
    steps: v.optional(v.number()),
    notes: v.optional(v.string()),
    closedAt: v.optional(v.number()),
    mealCount: v.number(),
    autoMealsPending: v.optional(v.boolean()),
  })
    .index("by_user_day", ["userId", "logicalDay"])
    .index("by_legacyId", ["legacyId"]),

  meals: defineTable({
    ...owned,
    ...tombstone,
    ...macros,
    logicalDay: v.string(),
    category: v.string(),
    name: v.string(),
    place: v.optional(v.string()),
    catalogItemId: v.optional(v.id("catalogItems")),
  })
    .index("by_user_day", ["userId", "logicalDay"])
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_legacyId", ["legacyId"]),

  routineSlots: defineTable({
    ...owned,
    ...tombstone,
    weekday: v.number(),
    label: v.string(),
  })
    .index("by_user_weekday", ["userId", "weekday"])
    .index("by_legacyId", ["legacyId"]),

  routineExercises: defineTable({
    ...owned,
    ...tombstone,
    label: v.string(),
    name: v.string(),
    exerciseCatalogId: v.optional(v.id("exerciseCatalog")),
    sort: v.number(),
    targetSets: v.number(),
    targetReps: v.number(),
    currentWeight: v.optional(v.number()),
    perSide: v.boolean(),
    incrementKg: v.number(),
    repsMax: v.optional(v.number()),
    targetSeconds: v.optional(v.number()),
    restSeconds: v.optional(v.number()),
    targetRir: v.optional(v.number()),
    notes: v.optional(v.string()),
    active: v.boolean(),
    updatedAt: v.number(),
  })
    .index("by_user_label", ["userId", "label"])
    .index("by_legacyId", ["legacyId"]),

  routineVersions: defineTable({
    ...owned,
    ...tombstone,
    effectiveFrom: v.optional(v.string()),
    endedOn: v.optional(v.string()),
    name: v.string(),
    reason: v.optional(v.string()),
    reviewOn: v.optional(v.string()),
    routine: v.any(),
    finalRoutine: v.optional(v.any()),
  })
    .index("by_user_from", ["userId", "effectiveFrom"])
    .index("by_legacyId", ["legacyId"]),

  plans: defineTable({
    ...owned,
    ...tombstone,
    effectiveFrom: v.string(),
    phase: v.string(),
    kcalDelta: v.optional(v.number()),
    proteinTarget: v.number(),
    fatMin: v.number(),
    fatMax: v.number(),
    fatFloor: v.number(),
    carbsGym: v.number(),
    carbsRest: v.number(),
    caloriesTarget: v.number(),
    caloriesRest: v.number(),
    decision: v.string(),
    reason: v.string(),
    reviewOn: v.optional(v.string()),
  })
    .index("by_user_from", ["userId", "effectiveFrom"])
    .index("by_legacyId", ["legacyId"]),

  workouts: defineTable({
    ...owned,
    ...tombstone,
    logicalDay: v.string(),
    label: v.optional(v.string()),
    notes: v.optional(v.string()),
    exercises: v.array(workoutExercise),
  })
    .index("by_user_day", ["userId", "logicalDay"])
    .index("by_legacyId", ["legacyId"]),

  exerciseCatalog: defineTable({
    externalId: v.string(),
    name: v.string(),
    category: v.optional(v.string()),
    bodyPart: v.optional(v.string()),
    equipment: v.optional(v.string()),
    target: v.optional(v.string()),
    muscleGroup: v.optional(v.string()),
    secondaryMuscles: v.optional(v.string()),
    gifPath: v.string(),
  }).index("by_externalId", ["externalId"]),

  bodyScans: defineTable({
    ...owned,
    ...tombstone,
    takenAt: v.number(),
    weightKg: v.optional(v.number()),
    skeletalMuscleKg: v.optional(v.number()),
    bodyFatKg: v.optional(v.number()),
    bodyFatPct: v.optional(v.number()),
    bmi: v.optional(v.number()),
    visceralFatLevel: v.optional(v.number()),
    totalBodyWaterL: v.optional(v.number()),
    bmrKcal: v.optional(v.number()),
    inbodyScore: v.optional(v.number()),
    device: v.optional(v.string()),
    location: v.optional(v.string()),
    memberId: v.optional(v.string()),
    heightCm: v.optional(v.number()),
    age: v.optional(v.number()),
    gender: v.optional(v.string()),
    bodyBalanceUpper: v.optional(v.string()),
    bodyBalanceLower: v.optional(v.string()),
    bodyBalanceUpperLower: v.optional(v.string()),
    proteinKg: v.optional(v.number()),
    mineralsKg: v.optional(v.number()),
    boneMineralKg: v.optional(v.number()),
    softLeanMassKg: v.optional(v.number()),
    fatFreeMassKg: v.optional(v.number()),
    bodyCellMassKg: v.optional(v.number()),
    ecwRatio: v.optional(v.number()),
    phaseAngle: v.optional(v.number()),
    smi: v.optional(v.number()),
    visceralFatAreaCm2: v.optional(v.number()),
    waistCircumferenceCm: v.optional(v.number()),
    waistHipRatio: v.optional(v.number()),
    obesityDegreePct: v.optional(v.number()),
    recommendedKcal: v.optional(v.number()),
    targetWeightKg: v.optional(v.number()),
    weightControlKg: v.optional(v.number()),
    fatControlKg: v.optional(v.number()),
    muscleControlKg: v.optional(v.number()),
    segmental: v.optional(v.string()),
    notes: v.optional(v.string()),
  })
    .index("by_user_taken", ["userId", "takenAt"])
    .index("by_legacyId", ["legacyId"]),

  bodyMeasurements: defineTable({
    ...owned,
    ...tombstone,
    type: v.string(),
    value: v.optional(v.number()),
    logicalDay: v.string(),
  })
    .index("by_user_type_day", ["userId", "type", "logicalDay"])
    .index("by_legacyId", ["legacyId"]),

  fatigueLogs: defineTable({
    ...owned,
    ...tombstone,
    logicalDay: v.string(),
    timeOfDay: v.string(),
    score: v.optional(v.number()),
    sleepHours: v.optional(v.number()),
    sleepLocation: v.optional(v.string()),
  })
    .index("by_user_day_time", ["userId", "logicalDay", "timeOfDay"])
    .index("by_legacyId", ["legacyId"]),

  userRules: defineTable({
    ...owned,
    ...tombstone,
    key: v.string(),
    value: v.string(),
    active: v.boolean(),
  })
    .index("by_user_active_key", ["userId", "active", "key"])
    .index("by_legacyId", ["legacyId"]),

  healthEvents: defineTable({
    ...owned,
    ...tombstone,
    kind: v.string(),
    title: v.string(),
    details: v.optional(v.string()),
    startedOn: v.string(),
    resolvedOn: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_user_started", ["userId", "startedOn"])
    .index("by_legacyId", ["legacyId"]),

  pendingItems: defineTable({
    ...owned,
    ...tombstone,
    kind: v.string(),
    text: v.string(),
    dueOn: v.optional(v.string()),
    doneOn: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_user_done", ["userId", "doneOn"])
    .index("by_legacyId", ["legacyId"]),

  memoryFiles: defineTable({
    ...owned,
    ...tombstone,
    path: v.string(),
    content: v.string(),
    updatedAt: v.number(),
  })
    .index("by_user_path", ["userId", "path"])
    .index("by_legacyId", ["legacyId"]),

  pushSubscriptions: defineTable({
    ...owned,
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
  })
    .index("by_user_endpoint", ["userId", "endpoint"])
    .index("by_endpoint", ["endpoint"])
    .index("by_legacyId", ["legacyId"]),

  aiCredentials: defineTable({
    userId: v.id("users"),
    provider: v.string(),
    apiKeyEnc: v.string(),
    model: v.string(),
    reasoningEffort: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_user_provider", ["userId", "provider"]),

  aiEvents: defineTable({
    ...owned,
    provider: v.optional(v.string()),
    model: v.optional(v.string()),
    kind: v.string(),
    detail: v.optional(v.string()),
  })
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_legacyId", ["legacyId"]),

  importFiles: defineTable({
    ...owned,
    name: v.string(),
    status: v.union(
      v.literal("processing"),
      v.literal("done"),
      v.literal("error"),
    ),
    chunkIndex: v.number(),
    chunkTotal: v.number(),
    error: v.optional(v.string()),
    textHash: v.optional(v.string()),
    result: v.optional(v.string()),
    runId: v.optional(v.id("importRuns")),
    startedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user_name", ["userId", "name"])
    .index("by_legacyId", ["legacyId"]),

  importRuns: defineTable({
    userId: v.id("users"),
    createdAt: v.number(),
    status: v.union(
      v.literal("running"),
      v.literal("done"),
      v.literal("cancelled"),
      v.literal("error"),
    ),
    cancelled: v.boolean(),
    dismissed: v.boolean(),
    files: v.array(
      v.object({
        name: v.string(),
        storageId: v.optional(v.id("_storage")),
        status: v.union(
          v.literal("pending"),
          v.literal("processing"),
          v.literal("done"),
          v.literal("error"),
          v.literal("cancelled"),
        ),
        cached: v.boolean(),
        error: v.optional(v.string()),
      }),
    ),
    error: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_user_created", ["userId", "createdAt"]),

  importChunks: defineTable({
    userId: v.id("users"),
    createdAt: v.number(),
    runId: v.id("importRuns"),
    fileName: v.string(),
    index: v.number(),
    total: v.number(),
    cacheHash: v.string(),
    text: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("retrying"),
      v.literal("done"),
      v.literal("skipped"),
      v.literal("failed"),
      v.literal("cancelled"),
    ),
    attempts: v.number(),
    result: v.optional(v.string()),
    error: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_user_hash", ["userId", "cacheHash", "status"])
    .index("by_run_file_status", ["runId", "fileName", "status", "index"]),

  writeReceipts: defineTable({
    userId: v.id("users"),
    key: v.string(),
    tool: v.string(),
    source: writeSource,
    inputJson: v.string(),
    receiptJson: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_user_key", ["userId", "key"]),

  coachTurns: defineTable({
    userId: v.id("users"),
    threadId: v.string(),
    runId: v.optional(v.string()),
    order: v.optional(v.number()),
    startedAt: v.number(),
    endedAt: v.optional(v.number()),
    outcome: v.optional(v.string()),
    summary: v.optional(v.boolean()),
    hiddenPrompt: v.optional(v.boolean()),
    limited: v.optional(v.boolean()),
    analyticsConsent: v.boolean(),
    receipts: v.optional(v.string()),
    learned: v.optional(v.array(v.string())),
    notice: v.optional(v.string()),
    warning: v.optional(v.string()),
    daySummary: v.optional(v.string()),
    ruleBased: v.optional(v.boolean()),
    failure: v.optional(v.string()),
    undoneAt: v.optional(v.number()),
    queue: v.optional(replyQueue),
  })
    .index("by_user_started", ["userId", "startedAt"])
    .index("by_user_run", ["userId", "runId"])
    .index("by_thread_order", ["threadId", "order"])
    .index("by_ended_started", ["endedAt", "startedAt"]),

  coachJobs: defineTable({
    userId: v.id("users"),
    turnId: v.id("coachTurns"),
    threadId: v.string(),
    kind: coachJobKind,
    promptMessageId: v.string(),
    state: coachJobState,
    attempt: v.number(),
    steps: v.optional(v.number()),
    entryId: v.optional(v.string()),
    createdAt: v.number(),
    queuedAt: v.optional(v.number()),
    claimedAt: v.optional(v.number()),
    heartbeatAt: v.optional(v.number()),
    firstTokenAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    error: v.optional(v.string()),
  })
    .index("by_state_created", ["state", "createdAt"])
    .index("by_turn", ["turnId"])
    .index("by_user", ["userId"]),

  coachLive: defineTable({
    userId: v.id("users"),
    jobId: v.id("coachJobs"),
    turnId: v.id("coachTurns"),
    threadId: v.string(),
    text: v.string(),
    updatedAt: v.number(),
  })
    .index("by_job", ["jobId"])
    .index("by_thread", ["threadId"])
    .index("by_user", ["userId"]),

  coachCalls: defineTable({
    userId: v.id("users"),
    jobId: v.id("coachJobs"),
    stepIndex: v.number(),
    toolCallId: v.string(),
    toolName: v.string(),
    inThread: v.optional(v.boolean()),
    input: v.string(),
    output: v.string(),
    createdAt: v.number(),
  })
    .index("by_job_step_call", ["jobId", "stepIndex", "toolCallId"])
    .index("by_user", ["userId"]),

  modelCatalogCache: defineTable({
    key: v.string(),
    value: v.string(),
    expiresAt: v.number(),
  }).index("by_key", ["key"]),

  writeChanges: defineTable({
    ...owned,
    source: writeSource,
    legacySource: v.optional(v.string()),
    receiptId: v.optional(v.id("writeReceipts")),
    table: v.string(),
    op: writeOp,
    docId: v.string(),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
  })
    .index("by_receipt", ["receiptId"])
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_legacyId", ["legacyId"]),
});
