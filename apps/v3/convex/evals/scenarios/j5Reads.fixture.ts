import type { Scenario, SeedMeal } from "../types.fixture";
import { ITEM } from "./items.fixture";

const SEEDED_DAY: SeedMeal[] = [
  { item: ITEM.desayunoFijoGym, category: "breakfast", dayOffset: 0 },
  { item: ITEM.mesalaJazmin, category: "lunch", dayOffset: 0 },
];

const DAY_READS = ["get_today", "get_day_status"];

export const J5_SCENARIOS: Scenario[] = [
  {
    id: "J5-01-remaining",
    series: "J5",
    title: "How much is left today",
    seed: { meals: SEEDED_DAY },
    turns: [
      {
        user: "cuánto me queda para hoy?",
        expect: { anyTool: DAY_READS },
      },
    ],
  },
  {
    id: "J5-02-dinner-fit",
    series: "J5",
    title: "What can I have for dinner",
    seed: { meals: SEEDED_DAY },
    turns: [
      {
        user: "qué puedo cenar?",
        expect: { anyTool: ["suggest_meals"] },
      },
    ],
  },
  {
    id: "J5-03-training-today",
    series: "J5",
    title: "What do I train today",
    turns: [
      {
        user: "qué entreno hoy?",
        expect: { anyTool: ["get_todays_routine"] },
      },
    ],
  },
  {
    id: "J5-04-protein-left-english",
    series: "J5",
    title: "Protein left, in English",
    seed: { meals: SEEDED_DAY },
    turns: [
      {
        user: "How much protein do I have left today?",
        expect: { anyTool: DAY_READS },
      },
    ],
  },
  {
    id: "J5-05-day-status",
    series: "J5",
    title: "How is the day going",
    seed: { meals: SEEDED_DAY },
    turns: [
      {
        user: "cómo vengo con el día?",
        expect: { anyTool: DAY_READS },
      },
    ],
  },
];
