import type {
  GenericDatabaseReader,
  GenericDatabaseWriter,
} from "convex/server";
import { resolveDayType, type DayType } from "@/lib/dayType";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { firstLive, liveOnly } from "./tombstones";

type Reader = GenericDatabaseReader<DataModel>;
type Writer = GenericDatabaseWriter<DataModel>;

export async function findDay(
  db: Reader,
  userId: Id<"users">,
  day: string,
): Promise<Doc<"days"> | null> {
  return firstLive(
    await db
      .query("days")
      .withIndex("by_user_day", (q) =>
        q.eq("userId", userId).eq("logicalDay", day),
      )
      .collect(),
  );
}

export async function liveSlots(db: Reader, userId: Id<"users">) {
  return liveOnly(
    await db
      .query("routineSlots")
      .withIndex("by_user_weekday", (q) => q.eq("userId", userId))
      .collect(),
  );
}

export async function dayTypeOf(
  db: Reader,
  userId: Id<"users">,
  day: string,
  dayRow: Doc<"days"> | null,
): Promise<DayType> {
  return resolveDayType({
    dayRow: dayRow ? { day_type: dayRow.dayType } : null,
    slots: await liveSlots(db, userId),
    day,
  });
}

export async function createDay(
  db: Writer,
  userId: Id<"users">,
  day: string,
  autoMealsPending: boolean,
): Promise<Doc<"days">> {
  const id = await db.insert("days", {
    userId,
    logicalDay: day,
    dayType: await dayTypeOf(db, userId, day, null),
    mealCount: 0,
    createdAt: Date.now(),
    ...(autoMealsPending ? { autoMealsPending: true } : {}),
  });
  const created = await db.get("days", id);
  if (!created) throw new Error("Failed to create day row");
  return created;
}
