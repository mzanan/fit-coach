import type { Scenario } from "../types.fixture";
import { ITEM } from "./items.fixture";

export const J4_SCENARIOS: Scenario[] = [
  {
    id: "J4-01-fatigue-sleep",
    series: "J4",
    title: "Morning fatigue with sleep",
    turns: [
      {
        user: "dormí 7 horas en casa y me levanté con energía 4 de 5",
        expect: {
          tools: ["log_fatigue"],
          required: ["fatigueLogs"],
          values: [
            { table: "fatigueLogs", field: "sleepHours", equals: 7 },
            { table: "fatigueLogs", field: "score", equals: 4 },
          ],
        },
      },
    ],
  },
  {
    id: "J4-02-workout-sets",
    series: "J4",
    title: "Workout session with sets",
    turns: [
      {
        user: "hoy en el gym hice press de banca 3 series de 10 con 60kg y sentadilla 3x8 con 80kg",
        expect: { tools: ["log_workout_session"], required: ["workouts"] },
      },
    ],
  },
  {
    id: "J4-03-waist",
    series: "J4",
    title: "Waist measurement",
    turns: [
      {
        user: "me medí la cintura: 84 cm",
        expect: {
          tools: ["log_measurement"],
          required: ["bodyMeasurements"],
          values: [
            { table: "bodyMeasurements", field: "type", equals: "waist" },
            { table: "bodyMeasurements", field: "value", equals: 84 },
          ],
        },
      },
    ],
  },
  {
    id: "J4-04-close-day",
    series: "J4",
    title: "Close the day with steps (card auto-approved)",
    turns: [
      {
        user: "cerrá el día, hoy hice 9500 pasos",
        expect: {
          tools: ["close_day"],
          required: ["days"],
          values: [{ table: "days", field: "steps", equals: 9500 }],
        },
      },
    ],
  },
  {
    id: "J4-05-meal-and-fatigue",
    series: "J4",
    title: "Multi-intent: meal plus fatigue",
    turns: [
      {
        user: "almorcé el shawarma de res y ahora estoy fundido, energía 2 de 5",
        expect: {
          tools: ["log_meal", "log_fatigue"],
          required: ["fatigueLogs"],
          meals: [{ item: ITEM.shawarmaRes, portions: 1, category: "lunch" }],
          values: [{ table: "fatigueLogs", field: "score", equals: 2 }],
        },
      },
    ],
  },
  {
    id: "J4-06-weight-english",
    series: "J4",
    title: "Weight measurement in English",
    turns: [
      {
        user: "My weight this morning was 78.4 kg, log it",
        expect: {
          tools: ["log_measurement"],
          required: ["bodyMeasurements"],
          values: [
            { table: "bodyMeasurements", field: "type", equals: "weight" },
            { table: "bodyMeasurements", field: "value", equals: 78.4 },
          ],
        },
      },
    ],
  },
  {
    id: "J4-07-steps-yesterday",
    series: "J4",
    title: "Yesterday's steps close yesterday, not today",
    turns: [
      {
        user: "ayer me olvidé de pasarte los pasos: hice 7000",
        expect: {
          tools: ["close_day"],
          required: ["days"],
          values: [
            { table: "days", field: "steps", equals: 7000, dayOffset: -1 },
          ],
        },
      },
    ],
  },
  {
    id: "J4-08-weight-yesterday",
    series: "J4",
    title: "A measurement taken yesterday lands on yesterday",
    turns: [
      {
        user: "ayer a la mañana pesé 77.2 kg, cargalo",
        expect: {
          tools: ["log_measurement"],
          required: ["bodyMeasurements"],
          values: [
            {
              table: "bodyMeasurements",
              field: "value",
              equals: 77.2,
              dayOffset: -1,
            },
          ],
        },
      },
    ],
  },
  {
    id: "J4-09-dinner-yesterday",
    series: "J4",
    title: "A meal eaten last night lands on yesterday",
    turns: [
      {
        user: "anoche cené el shawarma de res, no te lo pasé",
        expect: {
          tools: ["log_meal"],
          mealsOn: [
            { dayOffset: -1, rows: [{ item: ITEM.shawarmaRes, portions: 1 }] },
          ],
          counts: [{ dayOffset: 0, count: 0 }],
        },
      },
    ],
  },
];
