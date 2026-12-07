import type { Id } from "../_generated/dataModel";
import type { Harness } from "./harness.fixture";

const MISSING = "missing";

async function workoutOf(h: Harness, workoutId: Id<"workouts">) {
  return await h.t.run((ctx) => ctx.db.get("workouts", workoutId));
}

export async function exerciseKey(
  h: Harness,
  workoutId: Id<"workouts">,
  sort: number,
): Promise<string> {
  const doc = await workoutOf(h, workoutId);
  return doc?.exercises.find((e) => e.sort === sort)?.key ?? MISSING;
}

export async function setKey(
  h: Harness,
  workoutId: Id<"workouts">,
  sort: number,
  setIndex: number,
): Promise<string> {
  const doc = await workoutOf(h, workoutId);
  const exercise = doc?.exercises.find((e) => e.sort === sort);
  return exercise?.sets.find((s) => s.setIndex === setIndex)?.key ?? MISSING;
}

export async function componentKey(
  h: Harness,
  itemId: Id<"catalogItems">,
  position: number,
): Promise<string> {
  const doc = await h.t.run((ctx) => ctx.db.get("catalogItems", itemId));
  const sorted = [...(doc?.components ?? [])].sort((a, b) => a.sort - b.sort);
  return sorted[position]?.key ?? MISSING;
}
