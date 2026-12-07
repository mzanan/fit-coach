import type { Id } from "../_generated/dataModel";
import { upsertExerciseRows, type ExerciseRow } from "../model/exerciseCatalog";
import type { Harness } from "./harness.fixture";

export const exerciseRows: ExerciseRow[] = [
  {
    externalId: "0001",
    name: "barbell bench press",
    equipment: "barbell",
    target: "pectorals",
    gifPath: "gifs/0001.gif",
  },
  {
    externalId: "0002",
    name: "dumbbell curl",
    equipment: "dumbbell",
    target: "biceps",
    gifPath: "gifs/0002.gif",
  },
  {
    externalId: "0003",
    name: "band pull apart",
    equipment: "band",
    target: "upper back",
    gifPath: "gifs/0003.gif",
  },
  {
    externalId: "0004",
    name: "sled push",
    equipment: "sled machine",
    target: "quads",
    gifPath: "gifs/0004.gif",
  },
  {
    externalId: "0005",
    name: "incline bench press",
    equipment: "barbell",
    target: "pectorals",
    gifPath: "gifs/0005.gif",
  },
  {
    externalId: "0006",
    name: "plank",
    target: "abs",
    gifPath: "gifs/0006.gif",
  },
];

export async function seedExercises(
  t: Harness["t"],
): Promise<Record<string, Id<"exerciseCatalog">>> {
  await t.run((ctx) => upsertExerciseRows(ctx.db, exerciseRows));
  const docs = await t.run((ctx) => ctx.db.query("exerciseCatalog").collect());
  return Object.fromEntries(docs.map((doc) => [doc.externalId, doc._id]));
}

export function set(reps: number | null, weight: number | null) {
  return { reps, weight, per_side: false };
}

export function session(
  label: string,
  exercises: { name: string; sets: ReturnType<typeof set>[] }[],
) {
  return { session_type: label, exercises };
}
