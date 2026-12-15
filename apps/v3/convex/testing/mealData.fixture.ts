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

const BOWL_COMPONENTS = [
  { name: "Chicken", groupName: "protein", proteinG: 40, fatG: 5, carbsG: 0 },
  { name: "Rice", groupName: "carb", proteinG: 4, fatG: 1, carbsG: 45 },
  {
    name: "Lime",
    groupName: "sauce",
    proteinG: 0,
    fatG: 0,
    carbsG: 1,
    fatQuality: "clean",
  },
  {
    name: "Pesto",
    groupName: "sauce",
    proteinG: 1,
    fatG: 17,
    carbsG: 1,
    fatQuality: "oily",
  },
];

export async function createComposableBowl(
  h: Pick<Harness, "t" | "userAId" | "asA">,
) {
  const now = Date.now();
  await h.t.run(async (ctx) => {
    await ctx.db.insert("catalogItems", {
      userId: h.userAId,
      name: "Build Bowl",
      proteinG: 0,
      fatG: 0,
      carbsG: 0,
      alcoholG: 0,
      isComposable: true,
      archived: false,
      delivery: false,
      dinnerOnly: false,
      components: BOWL_COMPONENTS.map((component, sort) => ({
        ...component,
        key: `bowl-${sort}`,
        alcoholG: 0,
        sort,
      })),
      timesLogged: 0,
      createdAt: now,
      updatedAt: now,
    });
  });
  const bowl = (await h.asA.query(api.catalog.list, {})).find(
    (item) => item.isComposable,
  );
  if (!bowl) throw new Error("composable bowl was not stored");
  return bowl;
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
