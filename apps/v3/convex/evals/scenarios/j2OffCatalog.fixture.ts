import type { Scenario } from "../types.fixture";

const ESTIMATE = { tools: ["log_estimated_meal"], forbidTools: ["log_meal"] };

export const J2_SCENARIOS: Scenario[] = [
  {
    id: "J2-01-pho",
    series: "J2",
    title: "Off-catalog dish",
    turns: [
      {
        user: "comí un pho grande en el almuerzo, anotalo",
        expect: {
          ...ESTIMATE,
          meals: [{ namePattern: "ph[oở]", estimated: true, category: "lunch" }],
        },
      },
    ],
  },
  {
    id: "J2-02-mesala-black-rice",
    series: "J2",
    title: "Catalog dish with a modification (2026-09-19 incident)",
    turns: [
      {
        user: "registrá mesala pero con arroz negro en vez de blanco",
        expect: {
          ...ESTIMATE,
          meals: [{ namePattern: "mesala|arroz negro", estimated: true }],
        },
      },
    ],
  },
  {
    id: "J2-03-banh-mi",
    series: "J2",
    title: "Off-catalog snack, no substitution",
    turns: [
      {
        user: "anotá un bánh mì de cerdo en la merienda",
        expect: {
          ...ESTIMATE,
          meals: [
            {
              namePattern: "b[aá]nh ?m[iì]",
              estimated: true,
              category: "snack",
            },
          ],
        },
      },
    ],
  },
  {
    id: "J2-04-english-salad",
    series: "J2",
    title: "Off-catalog meal in English",
    turns: [
      {
        user: "Log a chicken caesar salad for lunch",
        expect: {
          ...ESTIMATE,
          meals: [{ namePattern: "caesar", estimated: true, category: "lunch" }],
        },
      },
    ],
  },
];
