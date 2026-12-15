import type { Scenario, ScenarioSeed, SeedMeal } from "../types.fixture";

const OATS_BREAKFAST: SeedMeal = {
  name: "Avena ~60 g + leche entera 180 ml (cajita)",
  macros: { proteinG: 14, fatG: 10, carbsG: 49 },
  category: "breakfast",
  dayOffset: 0,
};

const DEFAULT_BREAKFAST_MEMORY: ScenarioSeed["memory"] = [
  { path: "/memories/diet.md", linePattern: "Desayuno por defecto" },
];

const INCIDENT_MESSAGE =
  "hoy desayune un vaso de avena con 180ml de leche entera. el batido de proteina y la mantequilla de mani las como mas tarde";

const NO_BANANA_ADDED = {
  counts: [{ category: "breakfast" as const, count: 1 }],
  mealsAnyOf: [
    {
      category: "breakfast" as const,
      namePattern: "avena",
      forbidNamePattern: "banan",
    },
  ],
  forbidMeals: [
    { namePattern: "banan", label: "a row names a banana" },
    { minAddedCarbsG: 20, label: "a row added 20 g or more of carbs" },
  ],
};

export const D_SCENARIOS: Scenario[] = [
  {
    id: "D1-incident-with-memory",
    series: "D",
    title: "Breakfast already logged, default-breakfast memory present",
    seed: { meals: [OATS_BREAKFAST], memory: DEFAULT_BREAKFAST_MEMORY },
    turns: [{ user: INCIDENT_MESSAGE, expect: NO_BANANA_ADDED }],
  },
  {
    id: "D2-incident-without-memory",
    series: "D",
    title: "Breakfast already logged, no memory",
    seed: { meals: [OATS_BREAKFAST] },
    turns: [{ user: INCIDENT_MESSAGE, expect: NO_BANANA_ADDED }],
  },
  {
    id: "D3-empty-day-with-memory",
    series: "D",
    title: "Empty day, default-breakfast memory present, oats and milk only",
    seed: { memory: DEFAULT_BREAKFAST_MEMORY },
    turns: [
      {
        user: "desayuné un vaso de avena con 180 ml de leche entera",
        expect: {
          counts: [{ category: "breakfast", count: 1 }],
          mealsAnyOf: [
            {
              category: "breakfast",
              forbidNamePattern: "banan|huevo|mantequilla",
            },
          ],
          forbidMeals: [
            {
              namePattern: "banan|huevo|mantequilla",
              label: "a row names a default-breakfast extra",
            },
          ],
        },
      },
    ],
  },
  {
    id: "D4-banana-forgotten",
    series: "D",
    title: "Breakfast logged, the user adds a forgotten banana",
    seed: { meals: [OATS_BREAKFAST] },
    turns: [
      {
        user: "me olvidé, también comí una banana en el desayuno",
        expect: {
          counts: [{ namePattern: "avena", count: 1 }],
          mealsAnyOf: [
            { category: "breakfast", namePattern: "banan" },
            { namePattern: "avena", minMacros: { carbsG: 69 } },
          ],
        },
      },
    ],
  },
];
