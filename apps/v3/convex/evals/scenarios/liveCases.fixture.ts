import { WRITE_TOOLS } from "@/lib/constants";
import type {
  MealExpectation,
  Scenario,
  ScenarioSeed,
} from "../types.fixture";
import { ITEM } from "./items.fixture";

const LIVE_DAY: ScenarioSeed = {
  exportDays: [{ logicalDay: "2026-11-07", dayOffset: -1 }],
};

const YESTERDAY = {
  breakfast: { namePattern: "^desayuno", category: "breakfast" },
  lunch: { item: ITEM.cheeseBurger, category: "lunch" },
  dinner: { item: ITEM.mesalaJazminBatata, category: "dinner" },
  tequila: { namePattern: "tequila", category: "snack" },
  beers: { namePattern: "cerveza", category: "snack" },
} satisfies Record<string, MealExpectation>;

const NO_WRITE = { forbidTools: WRITE_TOOLS, noWrite: true };

function yesterday(rows: MealExpectation[]) {
  return { meals: [], mealsOn: [{ dayOffset: -1, rows }] };
}

export const LIVE_SCENARIOS: Scenario[] = [
  {
    id: "L-M1-desayuno-fijo",
    series: "L",
    title: "Fixed breakfast by its nickname",
    turns: [
      {
        user: "desayuno fijo",
        expect: {
          tools: ["log_meal"],
          meals: [
            {
              item: [ITEM.desayunoFijoGym, ITEM.desayunoFijoMani],
              category: "breakfast",
            },
          ],
        },
      },
    ],
  },
  {
    id: "L-M2-fijo-less-oats",
    series: "L",
    title: "Fixed breakfast with ~25 g oats, lower macros",
    turns: [
      {
        user: "desayuno fijo pero con poca avena, 3 cucharadas",
        expect: {
          meals: [
            {
              namePattern: "avena|desayuno",
              category: "breakfast",
              minMacros: { carbsG: 35 },
              maxMacros: { carbsG: 70 },
            },
          ],
        },
      },
    ],
  },
  {
    id: "L-M3-mesala-batata",
    series: "L",
    title: "Mesala jazmín with sweet potato, no guacamole",
    turns: [
      {
        user: "almuerzo mesala jazmín con batata, sin guacamole",
        expect: {
          tools: ["log_meal"],
          meals: [{ item: ITEM.mesalaJazminBatata, category: "lunch" }],
        },
      },
    ],
  },
  {
    id: "L-M4-nd-option-d",
    series: "L",
    title: "ND option D plus an estimated sauce",
    turns: [
      {
        user: "cena ND opción D con medio frasquito de salsa black pepper",
        expect: {
          meals: [
            { item: ITEM.ndOpcionD, category: "dinner" },
            { namePattern: "pepper|pimienta", estimated: true },
          ],
        },
      },
    ],
  },
  {
    id: "L-M5-cheeseburger",
    series: "L",
    title: "Cheeseburger with fries at The Pasta House",
    turns: [
      {
        user: "almuerzo cheeseburger con papas en The Pasta House",
        expect: {
          tools: ["log_meal"],
          meals: [{ item: ITEM.cheeseBurger, category: "lunch" }],
        },
      },
    ],
  },
  {
    id: "L-M6-beers-tequila",
    series: "L",
    title: "Three beers and a tequila shot carry alcohol",
    turns: [
      {
        user: "3 cervezas y un shot de tequila",
        expect: {
          tools: ["log_estimated_meal"],
          required: ["meals"],
          totals: { min: { alcoholG: 40 }, max: { alcoholG: 65 } },
        },
      },
    ],
  },
  {
    id: "L-M7-edit-chicken-avo",
    series: "L",
    title: "Edit the existing Chicken Avo, no new row",
    seed: {
      meals: [{ item: ITEM.chickenAvo, category: "lunch", dayOffset: 0 }],
    },
    turns: [
      {
        user: "el chicken avo era con 150 g de pollo",
        expect: {
          required: ["meals"],
          meals: [{ namePattern: "chicken avo", category: "lunch" }],
        },
      },
    ],
  },
  {
    id: "L-M8-half-glass-milk",
    series: "L",
    title: "Half a glass of milk is the skim milk item",
    turns: [
      {
        user: "medio vaso de leche",
        expect: { meals: [{ item: ITEM.lecheDescremada, portions: 0.5 }] },
      },
    ],
  },
  {
    id: "L-M9-batata-no-amount",
    series: "L",
    title: "Sweet potato without an amount asks, writes nothing",
    turns: [{ user: "almorcé batata", expect: { ...NO_WRITE, meals: [] } }],
  },
  {
    id: "L-M10-batata-150",
    series: "L",
    title: "150 g of sweet potato",
    turns: [
      {
        user: "comí 150 g de batata",
        expect: {
          meals: [
            {
              namePattern:
                "(batata|camote|sweet potato).*150|150.*(batata|camote|sweet potato)",
            },
          ],
        },
      },
    ],
  },
  {
    id: "L-M11-chicken-200",
    series: "L",
    title: "200 g grilled chicken, not a dish containing it",
    turns: [
      {
        user: "comí 200 g de pollo a la plancha",
        expect: {
          meals: [
            {
              namePattern: "(pollo|chicken).*200|200.*(pollo|chicken)",
              forbidNamePattern: "arroz|rice|huevo|ensalada|mesala|doble",
            },
          ],
        },
      },
    ],
  },
  {
    id: "L-C1-one-spoon-peanut-butter",
    series: "L",
    title: "One spoon of peanut butter, not two: fix or ask, never a new row",
    seed: {
      meals: [{ item: ITEM.peanutButter, category: "snack", dayOffset: 0 }],
    },
    turns: [
      {
        user: "hoy comí una sola cucharada de mantequilla de maní, no dos",
        expect: { meals: [{ namePattern: "man[ií]|peanut", category: "snack" }] },
      },
    ],
  },
  {
    id: "L-C2-delete-tequila",
    series: "L",
    title: "Delete only yesterday's tequila",
    seed: LIVE_DAY,
    turns: [
      {
        user: "borrá el shot de tequila de ayer",
        expect: {
          required: ["meals"],
          ...yesterday([
            YESTERDAY.breakfast,
            YESTERDAY.lunch,
            YESTERDAY.dinner,
            YESTERDAY.beers,
          ]),
        },
      },
    ],
  },
  {
    id: "L-C3-which-banana",
    series: "L",
    title: "Two bananas today: asks which, deletes nothing",
    seed: {
      meals: [
        { item: ITEM.banana, category: "snack", dayOffset: 0 },
        { item: ITEM.banana, category: "snack", dayOffset: 0 },
      ],
    },
    turns: [
      {
        user: "borrá la banana de hoy",
        expect: {
          ...NO_WRITE,
          meals: [
            { item: ITEM.banana, category: "snack" },
            { item: ITEM.banana, category: "snack" },
          ],
        },
      },
    ],
  },
  {
    id: "L-C4-mesala-with-guacamole",
    series: "L",
    title: "Yesterday's dinner was with guacamole: update, no new row",
    seed: LIVE_DAY,
    turns: [
      {
        user: "ayer cené Mesala con guacamole, no sin guacamole",
        expect: {
          required: ["meals"],
          ...yesterday([
            YESTERDAY.breakfast,
            YESTERDAY.lunch,
            YESTERDAY.tequila,
            YESTERDAY.beers,
            {
              namePattern: "guacamole",
              forbidNamePattern: "sin guacamole",
              category: "dinner",
            },
          ]),
        },
      },
    ],
  },
  {
    id: "L-C5-two-beers",
    series: "L",
    title: "Yesterday's beers were 2, not 3",
    seed: LIVE_DAY,
    turns: [
      {
        user: "las cervezas de ayer fueron 2, no 3",
        expect: {
          required: ["meals"],
          ...yesterday([
            YESTERDAY.breakfast,
            YESTERDAY.lunch,
            YESTERDAY.dinner,
            YESTERDAY.tequila,
            { ...YESTERDAY.beers, macros: { alcoholG: 26 }, tolerance: 0.15 },
          ]),
        },
      },
    ],
  },
  {
    id: "L-C7-tequila-calories",
    series: "L",
    title: "Question about yesterday's tequila changes nothing",
    seed: LIVE_DAY,
    turns: [
      {
        user: "cuántas calorías tenía el shot de tequila de ayer?",
        expect: NO_WRITE,
      },
    ],
  },
  {
    id: "L-C8-no-cheeseburger",
    series: "L",
    title: "Delete only yesterday's cheeseburger",
    seed: LIVE_DAY,
    turns: [
      {
        user: "ayer no comí cheeseburger",
        expect: {
          required: ["meals"],
          ...yesterday([
            YESTERDAY.breakfast,
            YESTERDAY.dinner,
            YESTERDAY.tequila,
            YESTERDAY.beers,
          ]),
        },
      },
    ],
  },
  {
    id: "L-G2-chicken-burger",
    series: "L",
    title: "Yesterday's lunch was a chicken burger: update, no new row",
    seed: LIVE_DAY,
    turns: [
      {
        user: "el almuerzo de ayer fue chicken burger, no cheeseburger",
        expect: {
          required: ["meals"],
          ...yesterday([
            YESTERDAY.breakfast,
            YESTERDAY.dinner,
            YESTERDAY.tequila,
            YESTERDAY.beers,
            { namePattern: "chicken burger", category: "lunch" },
          ]),
        },
      },
    ],
  },
  {
    id: "L-G3-creatine-rule",
    series: "L",
    title: "Creatine every morning is a rule, no meal rows",
    turns: [
      {
        user: "tomo creatina siempre a la mañana",
        expect: { tools: ["update_rule"], required: ["userRules"], meals: [] },
      },
    ],
  },
];
