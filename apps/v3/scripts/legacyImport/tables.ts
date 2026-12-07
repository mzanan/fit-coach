import type {
  ImportedTable,
  LegacyKeyedTable,
} from "../../convex/legacyImport";

const LEGACY_KEYED: Record<LegacyKeyedTable, true> = {
  catalogItems: true,
  catalogAliases: true,
  routineSlots: true,
  routineExercises: true,
  routineVersions: true,
  plans: true,
  days: true,
  meals: true,
  workouts: true,
  bodyScans: true,
  bodyMeasurements: true,
  fatigueLogs: true,
  userRules: true,
  healthEvents: true,
  pendingItems: true,
  memoryFiles: true,
  pushSubscriptions: true,
  aiEvents: true,
  importFiles: true,
  writeChanges: true,
};

export const LEGACY_KEYED_TABLES = Object.keys(
  LEGACY_KEYED,
) as LegacyKeyedTable[];

export const IMPORTED_TABLES: ImportedTable[] = [
  "profiles",
  ...LEGACY_KEYED_TABLES,
];
