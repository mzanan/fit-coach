import type { Id } from "../_generated/dataModel";
import { api } from "../_generated/api";
import type { Harness } from "./harness.fixture";

export const DAY = "2026-03-02";
export const NEXT_DAY = "2026-03-03";

type Caller = Harness["asA"];

export async function createItem(
  as: Caller,
  input: Record<string, unknown> = {},
): Promise<Id<"catalogItems">> {
  return await as.mutation(api.catalog.create, {
    input: {
      name: "Test Oats Bowl",
      protein_g: 20,
      fat_g: 10,
      carbs_g: 50,
      ...input,
    },
  });
}

export async function itemOf(t: Harness["t"], id: Id<"catalogItems">) {
  return await t.run(async (ctx) => await ctx.db.get("catalogItems", id));
}

export async function dayOf(t: Harness["t"], userId: Id<"users">, day: string) {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("days")
      .withIndex("by_user_day", (q) =>
        q.eq("userId", userId).eq("logicalDay", day),
      )
      .collect(),
  );
  return rows.find((row) => row.deletedAt === undefined) ?? null;
}

export async function addMeal(
  as: Caller,
  itemId: Id<"catalogItems">,
  day = DAY,
) {
  const result = await as.mutation(api.meals.addFromCatalog, {
    itemId,
    category: "lunch",
    day,
  });
  if (!result.ok) throw new Error(result.error);
  return result.id;
}
