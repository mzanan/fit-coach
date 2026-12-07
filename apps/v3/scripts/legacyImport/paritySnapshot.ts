export interface DayMacros {
  meals: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  alcoholG: number;
}

export interface ParitySnapshot {
  counts: Record<string, number>;
  macrosByDay: Map<string, DayMacros>;
  setsByWorkout: Map<string, number>;
  memoryByLegacyId: Map<string, string>;
}

export interface ParityRow {
  check: string;
  key: string;
  neon: string;
  convex: string;
  ok: boolean;
}

export interface ConvexMeal {
  legacyId?: string;
  logicalDay: string;
  proteinG: number;
  fatG: number;
  carbsG: number;
  alcoholG: number;
}

export interface ConvexWorkout {
  legacyId?: string;
  exercises: { sets: unknown[] }[];
}

export interface HashedMemory {
  legacyId?: string;
  path: string;
  hash: string;
}

const MACRO_TOLERANCE = 0.001;

export function emptyMacros(): DayMacros {
  return { meals: 0, proteinG: 0, fatG: 0, carbsG: 0, alcoholG: 0 };
}

export function macrosByDay(
  meals: readonly ConvexMeal[],
): Map<string, DayMacros> {
  const days = new Map<string, DayMacros>();
  for (const meal of meals) {
    if (meal.legacyId === undefined) continue;
    const day = days.get(meal.logicalDay) ?? emptyMacros();
    day.meals += 1;
    day.proteinG += meal.proteinG;
    day.fatG += meal.fatG;
    day.carbsG += meal.carbsG;
    day.alcoholG += meal.alcoholG;
    days.set(meal.logicalDay, day);
  }
  return days;
}

export function setsByWorkout(
  workouts: readonly ConvexWorkout[],
): Map<string, number> {
  return new Map(
    workouts.flatMap((workout) =>
      workout.legacyId === undefined
        ? []
        : [
            [
              workout.legacyId,
              workout.exercises.reduce((sum, e) => sum + e.sets.length, 0),
            ] as const,
          ],
    ),
  );
}

export function memoryByLegacyId(
  files: readonly HashedMemory[],
): Map<string, string> {
  return new Map(
    files.flatMap((file) =>
      file.legacyId === undefined
        ? []
        : [[file.legacyId, `${file.path} ${file.hash}`] as const],
    ),
  );
}

function formatMacros(day: DayMacros | undefined): string {
  if (!day) return "none";
  return `${day.meals} meals P${day.proteinG.toFixed(1)} F${day.fatG.toFixed(1)} C${day.carbsG.toFixed(1)} A${day.alcoholG.toFixed(1)}`;
}

function sameMacros(
  a: DayMacros | undefined,
  b: DayMacros | undefined,
): boolean {
  if (!a || !b) return a === b;
  return (
    a.meals === b.meals &&
    Math.abs(a.proteinG - b.proteinG) < MACRO_TOLERANCE &&
    Math.abs(a.fatG - b.fatG) < MACRO_TOLERANCE &&
    Math.abs(a.carbsG - b.carbsG) < MACRO_TOLERANCE &&
    Math.abs(a.alcoholG - b.alcoholG) < MACRO_TOLERANCE
  );
}

function keysOf<K>(...maps: Map<K, unknown>[]): K[] {
  return [...new Set(maps.flatMap((map) => [...map.keys()]))].sort();
}

function compareMaps<V>(
  check: string,
  neon: Map<string, V>,
  convex: Map<string, V>,
  same: (a: V | undefined, b: V | undefined) => boolean,
  format: (value: V | undefined) => string,
): ParityRow[] {
  return keysOf(neon, convex).map((key) => {
    const a = neon.get(key);
    const b = convex.get(key);
    return { check, key, neon: format(a), convex: format(b), ok: same(a, b) };
  });
}

export function compareParity(
  neon: ParitySnapshot,
  convex: ParitySnapshot,
): ParityRow[] {
  const counts = [
    ...new Set([...Object.keys(neon.counts), ...Object.keys(convex.counts)]),
  ].map((table) => {
    const a = neon.counts[table] ?? 0;
    const b = convex.counts[table] ?? 0;
    return {
      check: "rows",
      key: table,
      neon: String(a),
      convex: String(b),
      ok: a === b,
    };
  });
  const text = (value: string | number | undefined) =>
    value === undefined ? "none" : String(value);
  return [
    ...counts,
    ...compareMaps(
      "macros",
      neon.macrosByDay,
      convex.macrosByDay,
      sameMacros,
      formatMacros,
    ),
    ...compareMaps(
      "sets",
      neon.setsByWorkout,
      convex.setsByWorkout,
      (a, b) => a === b,
      text,
    ),
    ...compareMaps(
      "memory",
      neon.memoryByLegacyId,
      convex.memoryByLegacyId,
      (a, b) => a === b,
      text,
    ),
  ];
}
