import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";
import { createItem } from "./testing/mealData.fixture";

const payload = {
  days: [
    {
      day: "2026-03-02",
      meals: [
        {
          category: "lunch",
          name: "Chicken rice",
          protein_g: 40,
          fat_g: 10,
          carbs_g: 60,
        },
        {
          category: "lunch",
          name: "Chicken rice",
          protein_g: 40,
          fat_g: 10,
          carbs_g: 60,
        },
      ],
      workout: {
        label: "Push",
        exercises: [
          {
            name: "Bench",
            sets: [
              { reps: 8, weight: 60 },
              { reps: 6, weight: 62.5 },
            ],
          },
        ],
      },
    },
    {
      day: "2026-03-03",
      meals: [
        {
          category: "dinner",
          name: "Salmon",
          protein_g: 30,
          fat_g: 15,
          carbs_g: 0,
        },
      ],
    },
  ],
  catalog_items: [
    { name: "Import Bowl", protein_g: 20 },
    { name: "Existing Bowl" },
  ],
  rules: [{ key: "breakfast", value: "Oats on gym days" }],
  body_scans: [{ taken_at: "2026-03-02", weight_kg: 80 }],
};

describe("md import commit", () => {
  it("writes days, catalog, rules and scans, then skips everything on a rerun", async () => {
    const h = await setup();
    await createItem(h.asA, { name: "Existing Bowl" });

    const first = await h.asA.action(api.mdImportCommit.commit, { payload });
    expect(first).toEqual({
      meals: 3,
      workouts: 1,
      catalogItems: 1,
      rules: 1,
      bodyScans: 1,
      skippedCatalogItems: 1,
      skippedDuplicates: 0,
    });
    const workout = await h.asA.query(api.workouts.forDay, {
      day: "2026-03-02",
    });
    expect(workout?.exercises[0].sets.map((set) => set.weight)).toEqual([
      60, 62.5,
    ]);
    expect(new Set(workout?.exercises[0].sets.map((set) => set.key)).size).toBe(
      2,
    );

    const second = await h.asA.action(api.mdImportCommit.commit, { payload });
    expect(second).toMatchObject({
      meals: 0,
      workouts: 0,
      catalogItems: 0,
      bodyScans: 0,
      skippedDuplicates: 4,
    });
    const meals = await h.t.run((ctx) => ctx.db.query("meals").collect());
    expect(meals.filter((meal) => meal.userId === h.userAId)).toHaveLength(3);
    expect(
      (await h.t.run((ctx) => ctx.db.query("meals").collect())).filter(
        (meal) => meal.userId === h.userBId,
      ),
    ).toHaveLength(0);
  });

  it("rejects a malformed payload before writing anything", async () => {
    const h = await setup();
    await expect(
      h.asA.action(api.mdImportCommit.commit, {
        payload: { days: [{ day: "March 2", meals: [] }] },
      }),
    ).rejects.toThrow("Invalid import");
  });
  it("normalizes long rule keys and skips empty ones", async () => {
    const h = await setup();
    await h.asA.action(api.mdImportCommit.commit, {
      payload: {
        rules: [
          {
            key: "Preferred breakfast on training days before gym",
            value: "Oats",
          },
          { key: "  ", value: "ignored" },
          {
            key: "Water intake goal on hot days in Saigon area a",
            value: "3 L",
          },
        ],
      },
    });
    const rules = await h.t.run((ctx) => ctx.db.query("userRules").collect());
    expect(rules.map((rule) => rule.key)).toEqual([
      "preferred_breakfast_on_training_days_bef",
      "water_intake_goal_on_hot_days_in_saigon",
    ]);
  });
});
