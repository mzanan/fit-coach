import type { GenericDatabaseWriter } from "convex/server";
import type { Change } from "convex-helpers/server/triggers";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { createDay, findDay } from "./days";

export const DERIVED_FIELDS = ["mealCount", "timesLogged"] as const;

type Writer = GenericDatabaseWriter<DataModel>;

function liveMeal(doc: Doc<"meals"> | null): Doc<"meals"> | null {
  return doc && doc.deletedAt === undefined ? doc : null;
}

async function shiftMealCount(db: Writer, meal: Doc<"meals">, delta: number) {
  const day =
    (await findDay(db, meal.userId, meal.logicalDay)) ??
    (await createDay(db, meal.userId, meal.logicalDay, true));
  await db.patch("days", day._id, {
    mealCount: Math.max(0, day.mealCount + delta),
  });
}

async function shiftTimesLogged(
  db: Writer,
  itemId: Id<"catalogItems"> | undefined,
  delta: number,
) {
  if (!itemId) return;
  const item = await db.get("catalogItems", itemId);
  if (!item) return;
  await db.patch("catalogItems", itemId, {
    timesLogged: Math.max(0, item.timesLogged + delta),
  });
}

export async function updateMealCounters(
  db: Writer,
  change: Change<DataModel, "meals">,
): Promise<void> {
  const before = liveMeal(change.oldDoc);
  const after = liveMeal(change.newDoc);
  const sameDay = before && after && before.logicalDay === after.logicalDay;
  const sameItem =
    before && after && before.catalogItemId === after.catalogItemId;
  if (before && !sameDay) await shiftMealCount(db, before, -1);
  if (after && !sameDay) await shiftMealCount(db, after, 1);
  if (before && !sameItem) await shiftTimesLogged(db, before.catalogItemId, -1);
  if (after && !sameItem) await shiftTimesLogged(db, after.catalogItemId, 1);
}
