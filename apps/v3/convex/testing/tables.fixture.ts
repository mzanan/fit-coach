import type { WithoutSystemFields } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { OwnedTable } from "../model/ownership";

export interface FixtureRefs {
  userId: Id<"users">;
  itemId?: Id<"catalogItems">;
  runId?: Id<"importRuns">;
  storageId?: Id<"_storage">;
  turnId?: Id<"coachTurns">;
  jobId?: Id<"coachJobs">;
}

function requireRun(runId: Id<"importRuns"> | undefined): Id<"importRuns"> {
  if (!runId) throw new Error("An importChunks fixture needs a runId");
  return runId;
}

function requireItem(
  itemId: Id<"catalogItems"> | undefined,
): Id<"catalogItems"> {
  if (!itemId) throw new Error("A catalogAliases fixture needs an itemId");
  return itemId;
}

function requireStorage(storageId: Id<"_storage"> | undefined): Id<"_storage"> {
  if (!storageId) throw new Error("An uploads fixture needs a storageId");
  return storageId;
}

function requireTurn(turnId: Id<"coachTurns"> | undefined): Id<"coachTurns"> {
  if (!turnId) throw new Error("A coach job fixture needs a turnId");
  return turnId;
}

function requireJob(jobId: Id<"coachJobs"> | undefined): Id<"coachJobs"> {
  if (!jobId) throw new Error("A coachLive fixture needs a jobId");
  return jobId;
}

type Fixtures = {
  [T in OwnedTable]: (refs: FixtureRefs) => WithoutSystemFields<Doc<T>>;
};

const createdAt = 1_700_000_000_000;

export const ownedFixtures: Fixtures = {
  probe: ({ userId }) => ({ userId, label: "secret" }),
  uploads: ({ userId, storageId }) => ({
    userId,
    storageId: requireStorage(storageId),
  }),
  profiles: ({ userId }) => ({
    userId,
    sex: "male",
    timezone: "Asia/Ho_Chi_Minh",
    dayCutoffHour: 4,
    createdAt,
    updatedAt: createdAt,
  }),
  catalogItems: ({ userId }) => ({
    userId,
    createdAt,
    updatedAt: createdAt,
    name: "Chicken rice",
    proteinG: 30,
    fatG: 10,
    carbsG: 60,
    alcoholG: 0,
    isComposable: false,
    archived: false,
    delivery: false,
    dinnerOnly: false,
    components: [],
    timesLogged: 0,
  }),
  catalogAliases: ({ userId, itemId }) => ({
    userId,
    createdAt,
    itemId: requireItem(itemId),
    aliasNorm: "com ga",
    source: "user",
  }),
  days: ({ userId }) => ({
    userId,
    createdAt,
    logicalDay: "2026-12-01",
    dayType: "gym",
    mealCount: 0,
  }),
  meals: ({ userId }) => ({
    userId,
    createdAt,
    logicalDay: "2026-12-01",
    category: "lunch",
    name: "Chicken rice",
    proteinG: 30,
    fatG: 10,
    carbsG: 60,
    alcoholG: 0,
  }),
  routineSlots: ({ userId }) => ({
    userId,
    createdAt,
    weekday: 1,
    label: "Push",
  }),
  routineExercises: ({ userId }) => ({
    userId,
    createdAt,
    updatedAt: createdAt,
    label: "Push",
    name: "Bench press",
    sort: 0,
    targetSets: 3,
    targetReps: 8,
    perSide: false,
    incrementKg: 2.5,
    active: true,
  }),
  routineVersions: ({ userId }) => ({
    userId,
    createdAt,
    name: "Base",
    routine: { days: [] },
  }),
  plans: ({ userId }) => ({
    userId,
    createdAt,
    effectiveFrom: "2026-12-01",
    phase: "cut",
    proteinTarget: 160,
    fatMin: 50,
    fatMax: 80,
    fatFloor: 40,
    carbsGym: 250,
    carbsRest: 150,
    caloriesTarget: 2400,
    caloriesRest: 2000,
    decision: "Start cut",
    reason: "Test",
  }),
  workouts: ({ userId }) => ({
    userId,
    createdAt,
    logicalDay: "2026-12-01",
    exercises: [
      {
        key: "exercise-1",
        name: "Bench press",
        sort: 0,
        sets: [
          {
            key: "set-1",
            setIndex: 1,
            reps: 8,
            weight: 60,
            perSide: false,
            isPr: false,
          },
        ],
      },
    ],
  }),
  bodyScans: ({ userId }) => ({
    userId,
    createdAt,
    takenAt: createdAt,
    weightKg: 75,
  }),
  bodyMeasurements: ({ userId }) => ({
    userId,
    createdAt,
    type: "waist",
    value: 80,
    logicalDay: "2026-12-01",
  }),
  fatigueLogs: ({ userId }) => ({
    userId,
    createdAt,
    logicalDay: "2026-12-01",
    timeOfDay: "morning",
    score: 2,
  }),
  userRules: ({ userId }) => ({
    userId,
    createdAt,
    key: "location",
    value: "Hanoi",
    active: true,
  }),
  healthEvents: ({ userId }) => ({
    userId,
    createdAt,
    updatedAt: createdAt,
    kind: "injury",
    title: "Sore knee",
    startedOn: "2026-12-01",
  }),
  pendingItems: ({ userId }) => ({
    userId,
    createdAt,
    updatedAt: createdAt,
    kind: "shopping",
    text: "Oats",
  }),
  memoryFiles: ({ userId }) => ({
    userId,
    createdAt,
    updatedAt: createdAt,
    path: "/memories/food.md",
    content: "# Food\n",
  }),
  pushSubscriptions: ({ userId }) => ({
    userId,
    createdAt,
    endpoint: "https://push.example.com/a",
    p256dh: "key",
    auth: "auth",
  }),
  aiCredentials: ({ userId }) => ({
    userId,
    provider: "groq",
    apiKeyEnc: "cipher",
    model: "model",
    reasoningEffort: "low",
    createdAt,
    updatedAt: createdAt,
  }),
  aiEvents: ({ userId }) => ({ userId, createdAt, kind: "exchange" }),
  importFiles: ({ userId }) => ({
    userId,
    createdAt,
    name: "notes.md",
    status: "done",
    chunkIndex: 1,
    chunkTotal: 1,
    startedAt: createdAt,
    updatedAt: createdAt,
  }),
  importRuns: ({ userId }) => ({
    userId,
    createdAt,
    status: "done",
    cancelled: false,
    dismissed: false,
    files: [{ name: "notes.md", status: "done", cached: false }],
    updatedAt: createdAt,
  }),
  importChunks: ({ userId, runId }) => ({
    userId,
    createdAt,
    runId: requireRun(runId),
    fileName: "notes.md",
    index: 0,
    total: 1,
    cacheHash: "hash",
    status: "done",
    attempts: 1,
    result: "{}",
    updatedAt: createdAt,
  }),
  writeReceipts: ({ userId }) => ({
    userId,
    key: "coach:run:call",
    tool: "log_meal",
    source: "coach",
    inputJson: "{}",
    createdAt,
  }),
  writeChanges: ({ userId }) => ({
    userId,
    createdAt,
    source: "app",
    table: "meals",
    op: "insert",
    docId: "doc",
    after: { name: "Chicken rice" },
  }),
  coachTurns: ({ userId }) => ({
    userId,
    threadId: "thread",
    runId: "run",
    startedAt: createdAt,
    analyticsConsent: false,
  }),
  coachJobs: ({ userId, turnId }) => ({
    userId,
    turnId: requireTurn(turnId),
    threadId: "thread",
    kind: "prompt",
    promptMessageId: "run",
    state: "new",
    attempt: 0,
    createdAt,
  }),
  coachLive: ({ userId, turnId, jobId }) => ({
    userId,
    jobId: requireJob(jobId),
    turnId: requireTurn(turnId),
    threadId: "thread",
    text: "partial answer",
    updatedAt: createdAt,
  }),
  coachCalls: ({ userId, jobId }) => ({
    userId,
    jobId: requireJob(jobId),
    stepIndex: 0,
    toolCallId: "call",
    toolName: "log_meal",
    input: "{}",
    output: "{}",
    createdAt,
  }),
};
