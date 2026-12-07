import { describe, expect, it } from "vitest";

import { catalogSwitchError, catalogSwitchPatch } from "@/lib/mealEdit";

const OAT = {
  catalog_item_id: "latte-oat",
  name: "Latte con oat milk",
  place: null,
  protein_g: 2,
  fat_g: 5,
  carbs_g: 16,
  alcohol_g: 0,
  fat_quality: null,
};

describe("catalogSwitchError", () => {
  it("allows a plain edit without a catalog item", () => {
    expect(catalogSwitchError({ scale: 0.5 })).toBeNull();
  });

  it("needs the item name with the item id", () => {
    expect(catalogSwitchError({ catalog_item_id: "latte-oat" })).toMatch(/item_name/);
  });

  it("refuses hand-written macros with a catalog item", () => {
    expect(catalogSwitchError({ catalog_item_id: "latte-oat", item_name: "Latte con oat milk", protein_g: 3 })).toMatch(
      /no name, scale or macros/,
    );
    expect(catalogSwitchError({ catalog_item_id: "latte-oat", item_name: "Latte con oat milk", category: "snack" })).toBeNull();
  });
});

describe("catalogSwitchPatch", () => {
  it("takes the name, macros and link from the catalog item", () => {
    expect(catalogSwitchPatch(OAT, undefined)).toEqual({
      catalog_item_id: "latte-oat",
      name: "Latte con oat milk",
      place: null,
      protein_g: 2,
      fat_g: 5,
      carbs_g: 16,
      alcohol_g: 0,
      fat_quality: null,
    });
  });

  it("keeps a category change", () => {
    expect(catalogSwitchPatch(OAT, "snack").category).toBe("snack");
  });
});
