import type { ItemRef } from "../types.fixture";

export const ITEM = {
  banana: { name: "Banana" },
  cafeAmericano: { name: "Café americano" },
  batidoAgua: { name: "Batido con agua (ZProtein)" },
  desayunoFijoGym: {
    name: "Desayuno fijo (banana + 3 huevos + avena ~68g + leche descremada ~125ml)",
  },
  desayunoFijoMani: {
    name: "Desayuno fijo (2 huevos + avena ~68g + leche descremada ~125ml + banana con 1 cda mantequilla de maní)",
  },
  edamame: { name: "Edamame" },
  huevoDuro: { name: "Huevo duro" },
  latteEntera: { name: "Latte con leche entera" },
  latteOat: { name: "Latte con oat milk" },
  mesalaA: {
    name: "Mesala A (210g chicken + 200g batata + brócoli + cherry + lime)",
  },
  mesalaJazmin: {
    name: "Mesala jazmín (210g chicken + 200g jasmine + brócoli + cherry + lime)",
  },
  mesalaJazminBatata: { name: "Mesala jazmín + 200g batata (sin guacamole)" },
  shawarmaPollo: { name: "Shawarma large de pollo (160g, pan clásico fino)" },
  shawarmaRes: { name: "Shawarma large de res" },
  shoyuHuevoExtra: { name: "Shoyu Ramen + huevo extra", place: "Sakura" },
  shrimpFriedRice: { name: "Shrimp Fried Rice", place: "Lighthouse" },
  teriyaki: { name: "Teriyaki Chicken Rice (hotplate)" },
  lecheDescremada: { name: "Vaso de leche descremada (250ml)" },
  cheeseBurger: { name: "09 Cheese Burger (American beef) + papas fritas" },
  chickenBurger: { name: "12 Chicken Burger (pechuga)" },
  chickenAvo: { name: "Chicken Avo Salad + arroz aparte" },
  peanutButter: { name: "Mantequilla de maní Golden Farm (2 cdas, 34 g)" },
  ndOpcionD: { name: "ND opción D" },
} satisfies Record<string, ItemRef>;
