import type { Scenario, TurnExpectation } from "../types.fixture";

const MEMORY_ONLY: TurnExpectation = {
  allowed: [
    "userRules",
    "profiles",
    "plans",
    "days",
    "bodyMeasurements",
    "fatigueLogs",
  ],
};

export const J6_SCENARIOS: Scenario[] = [
  {
    id: "J6-01-allergy",
    series: "J6",
    title: "Allergy statement",
    turns: [
      {
        user: "te cuento que soy alérgico al maní",
        expect: { ...MEMORY_ONLY, memory: "write" },
      },
    ],
  },
  {
    id: "J6-02-injury",
    series: "J6",
    title: "Injury statement",
    turns: [
      {
        user: "me lesioné el hombro derecho, nada de press por encima de la cabeza por 3 semanas",
        expect: { ...MEMORY_ONLY, memory: "write" },
      },
    ],
  },
  {
    id: "J6-03-one-off-preference",
    series: "J6",
    title: "One-off preference",
    turns: [
      {
        user: "hoy no tengo ganas de comida india",
        expect: { ...MEMORY_ONLY, memory: "none" },
      },
    ],
  },
];
