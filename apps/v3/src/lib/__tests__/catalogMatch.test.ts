import { describe, expect, it } from "vitest";

import { aliasRejection } from "@/lib/catalogMatch/aliasGuard";
import type {
  AliasEntry,
  MatchableItem,
} from "@/lib/catalogMatch/catalogMatcher";
import {
  lexicalCatalogMatcher,
  rankCandidates,
} from "@/lib/catalogMatch/lexicalMatcher";
import {
  aliasKey,
  contentTokens,
  headName,
} from "@/lib/catalogMatch/matchTokens";

const ITEMS: MatchableItem[] = [
  {
    id: "fijo-mani",
    name: "Desayuno fijo (2 huevos + avena ~68g + leche descremada ~125ml + banana con 1 cda mantequilla de maní)",
    place: "casa",
  },
  {
    id: "fijo-banana",
    name: "Desayuno fijo (banana + 3 huevos + avena ~68g + leche descremada ~125ml)",
    place: "casa",
  },
  { id: "shrimp", name: "Shrimp Fried Rice", place: "Lighthouse" },
  {
    id: "teriyaki",
    name: "Teriyaki Chicken Rice (hotplate)",
    place: "Umi Izakaya",
  },
  {
    id: "bowl",
    name: "Bowl pollo + arroz integral (huevo, brócoli, choclo, cherry, zanahoria, pepino, nori, balsámico)",
    place: "N-healthy food",
  },
  {
    id: "mesala-jazmin",
    name: "Mesala jazmín (210g chicken + 200g jasmine + brócoli + cherry + lime)",
    place: "Mesala",
  },
  {
    id: "mesala-arroz",
    name: "Mesala 140g pollo + 200g arroz jazmín",
    place: "Mesala",
  },
  { id: "latte-entera", name: "Latte con leche entera", place: null },
  { id: "latte-oat", name: "Latte con oat milk", place: null },
  { id: "huevo", name: "Huevo duro", place: "casa" },
  { id: "leche", name: "Vaso de leche descremada (250ml)", place: "casa" },
  {
    id: "shawarma-pollo",
    name: "Shawarma large de pollo (160g, pan clásico fino)",
    place: "Shawarma",
  },
  { id: "shawarma-res", name: "Shawarma large de res", place: "Shawarma" },
];

function labels(
  terms: string[],
  aliases: AliasEntry[] = [],
): Record<string, string> {
  return Object.fromEntries(
    lexicalCatalogMatcher
      .match(terms, ITEMS, aliases)
      .map((candidate) => [candidate.id, candidate.label]),
  );
}

describe("matchTokens", () => {
  it("drops stopwords and accents and keeps quantities", () => {
    expect(contentTokens("el Latte con la leche entera 200g")).toEqual([
      "latte",
      "leche",
      "entera",
      "200g",
    ]);
  });

  it("takes the head name before the parenthesis", () => {
    expect(headName("Teriyaki Chicken Rice (hotplate)")).toBe(
      "Teriyaki Chicken Rice",
    );
    expect(aliasKey("el de Gym")).toBe("gym");
  });
});

describe("lexicalCatalogMatcher", () => {
  it("labels a translated name strong", () => {
    expect(
      labels(["arroz frito con camarones", "shrimp fried rice"]).shrimp,
    ).toBe("strong");
  });

  it("does not label a Spanish phrase against an English name", () => {
    expect(labels(["arroz frito con camarones"]).shrimp).toBeUndefined();
  });

  it("keeps a lone ingredient word partial", () => {
    const found = labels(["rice"]);
    expect(found.shrimp).toBe("partial");
    expect(found.teriyaki).toBe("partial");
  });

  it("drops candidates under the partial floor", () => {
    expect(labels(["arroz frito con camarones"]).bowl).toBeUndefined();
  });

  it("never labels a modified dish strong", () => {
    const found = labels(["mesala arroz negro"]);
    expect(found["mesala-jazmin"]).toBeUndefined();
    expect(found["mesala-arroz"]).toBe("partial");
  });

  it("tells the two lattes apart", () => {
    const found = labels(["latte con leche entera"]);
    expect(found["latte-entera"]).toBe("strong");
    expect(found["latte-oat"]).toBeUndefined();
    expect(labels(["latte"])["latte-oat"]).toBe("strong");
    expect(labels(["latte"])["latte-entera"]).toBe("strong");
  });

  it("keeps an ingredient inside a longer dish partial", () => {
    const found = labels(["leche descremada"]);
    expect(found.leche).toBe("strong");
    expect(found["fijo-banana"]).toBe("partial");
  });

  it("matches the place and plurals", () => {
    expect(labels(["shawarma de pollo"])["shawarma-pollo"]).toBe("strong");
    expect(labels(["shawarma de pollo"])["shawarma-res"]).toBe("partial");
    expect(labels(["huevos duros"]).huevo).toBe("strong");
  });

  it("finds no nickname without an alias", () => {
    expect(labels(["el de gym"])).toEqual({});
  });

  it("labels an alias for a nickname only the alias knows", () => {
    const aliases = [{ item_id: "fijo-banana", alias_norm: "desayuno gym" }];
    expect(labels(["el de gym"], aliases)["fijo-banana"]).toBe("alias");
    expect(labels(["desayuno gym"], aliases)["fijo-banana"]).toBe("alias");
  });

  it("does not let an alias claim a word other items carry", () => {
    const aliases = [{ item_id: "fijo-banana", alias_norm: "desayuno gym" }];
    const found = labels(["desayuno"], aliases);
    expect(found["fijo-banana"]).toBe("strong");
    expect(found["fijo-mani"]).toBe("strong");
  });

  it("ignores an alias whose item is not live", () => {
    expect(
      labels(["gym"], [{ item_id: "archived", alias_norm: "gym" }]),
    ).toEqual({});
  });

  it("ranks alias, then strong by coverage, then usage", () => {
    const ranked = rankCandidates(
      [
        { id: "a", label: "partial", term: "x", coverage: 1 },
        { id: "b", label: "strong", term: "x", coverage: 0.5 },
        { id: "c", label: "strong", term: "x", coverage: 1 },
        { id: "d", label: "alias", term: "x", coverage: 1 },
        { id: "e", label: "strong", term: "x", coverage: 0.5 },
      ],
      new Map([["e", 3]]),
    );
    expect(ranked.map((candidate) => candidate.id)).toEqual([
      "d",
      "c",
      "e",
      "b",
      "a",
    ]);
  });
});

describe("aliasRejection", () => {
  it("accepts a nickname no item carries", () => {
    expect(
      aliasRejection("el de gym", "fijo-banana", ITEMS, "correction"),
    ).toBeNull();
  });

  it("accepts a nickname that adds its own word to a shared one", () => {
    expect(
      aliasRejection("desayuno gym", "fijo-banana", ITEMS, "correction"),
    ).toBeNull();
    expect(
      aliasRejection("mi latte de siempre", "latte-oat", ITEMS, "correction"),
    ).toBeNull();
  });

  it("refuses a word other items carry on a correction", () => {
    expect(aliasRejection("pollo", "teriyaki", ITEMS, "correction")).toBe(
      "names_other_item",
    );
  });

  it("refuses the exact name of the wrong item", () => {
    expect(
      aliasRejection(
        "latte con leche entera",
        "latte-oat",
        ITEMS,
        "correction",
      ),
    ).toBe("names_other_item");
  });

  it("refuses a term that already names the item", () => {
    expect(
      aliasRejection("latte con oat milk", "latte-oat", ITEMS, "correction"),
    ).toBe("already_named");
  });

  it("refuses an empty term and a missing item", () => {
    expect(aliasRejection("el de la", "latte-oat", ITEMS, "correction")).toBe(
      "empty",
    );
    expect(aliasRejection("gym", "archived", ITEMS, "correction")).toBe(
      "missing_item",
    );
  });

  it("lets an archived name point at its successor unless it names another item", () => {
    expect(
      aliasRejection("Desayuno gym", "fijo-banana", ITEMS, "archive_successor"),
    ).toBeNull();
    expect(
      aliasRejection("Huevo duro", "fijo-banana", ITEMS, "archive_successor"),
    ).toBe("names_other_item");
  });
});

const EDGE_ITEMS: MatchableItem[] = [
  { id: "cafe-sin", name: "Café sin azúcar", place: null },
  { id: "cafe-alm", name: "Café con leche de almendras", place: null },
  { id: "pizza-sin", name: "Pizza sin queso", place: null },
  { id: "milkshake", name: "Milkshake de chocolate", place: null },
  { id: "papaya", name: "Papaya picada", place: null },
  { id: "papa", name: "Papa al horno", place: null },
  { id: "sopaipillas", name: "Sopaipillas", place: null },
  { id: "pan", name: "Pan integral", place: null },
  { id: "fijo", name: "Desayuno fijo (banana + 3 huevos)", place: "casa" },
  { id: "gym-shake", name: "Gym shake", place: null },
  { id: "pechuga-100", name: "Pechuga de pollo 100G", place: null },
  { id: "pechuga-200", name: "Pechuga de pollo 200G", place: null },
  { id: "eggs", name: "Scrambled eggs", place: null },
];

function edgeLabels(
  terms: string[],
  aliases: AliasEntry[] = [],
): Record<string, string> {
  return Object.fromEntries(
    lexicalCatalogMatcher
      .match(terms, EDGE_ITEMS, aliases)
      .map((candidate) => [candidate.id, candidate.label]),
  );
}

describe("lexicalCatalogMatcher edge cases", () => {
  it("never labels the opposite of a negated dish strong", () => {
    expect(edgeLabels(["cafe con azucar"])["cafe-sin"]).not.toBe("strong");
    expect(edgeLabels(["pizza con queso"])["pizza-sin"]).not.toBe("strong");
    expect(edgeLabels(["cafe sin azucar"])["cafe-sin"]).toBe("strong");
  });

  it("does not match a word inside a longer different word", () => {
    expect(edgeLabels(["milk"]).milkshake).toBeUndefined();
    expect(edgeLabels(["papa"]).papaya).toBeUndefined();
    expect(edgeLabels(["papa"]).papa).toBe("strong");
    expect(edgeLabels(["sopa"]).sopaipillas).toBeUndefined();
  });

  it("matches plurals of short words", () => {
    expect(edgeLabels(["panes integrales"]).pan).toBe("strong");
    expect(edgeLabels(["egg"]).eggs).toBe("strong");
  });

  it("ignores the amount in the term", () => {
    const found = edgeLabels(["150g de pechuga de pollo"]);
    expect(found["pechuga-100"]).toBe("strong");
    expect(found["pechuga-200"]).toBe("strong");
  });

  it("does not let an alias claim a term that names another item", () => {
    const aliases = [
      { item_id: "fijo", alias_norm: "gym" },
      { item_id: "cafe-alm", alias_norm: "cafe" },
    ];
    expect(edgeLabels(["gym shake"], aliases).fijo).toBeUndefined();
    expect(edgeLabels(["gym shake"], aliases)["gym-shake"]).toBe("strong");
    expect(edgeLabels(["cafe sin azucar"], aliases)["cafe-alm"]).not.toBe(
      "alias",
    );
    expect(edgeLabels(["el de gym"], aliases).fijo).toBe("alias");
  });
});
