import { describe, expect, it } from "vitest";

import { duplicateMeal, measurementJump, type LoggedMeal } from "@/lib/writeChecks";

const logged: LoggedMeal[] = [
  { id: "m1", name: "Edamame", category: "lunch", catalog_item_id: "c1" },
  { id: "m2", name: "Phở  bò", category: "dinner", catalog_item_id: null },
];

describe("duplicateMeal", () => {
  it("finds the same catalog item in the same category", () => {
    expect(duplicateMeal(logged, { category: "lunch", catalogItemId: "c1" })?.id).toBe("m1");
  });

  it("allows the same catalog item in another category", () => {
    expect(duplicateMeal(logged, { category: "snack", catalogItemId: "c1" })).toBeUndefined();
  });

  it("matches an estimated meal by name ignoring case and spacing", () => {
    expect(duplicateMeal(logged, { category: "dinner", name: " phở bò " })?.id).toBe("m2");
  });
});

describe("measurementJump", () => {
  it("flags a weight far from the last one", () => {
    expect(measurementJump("weight", 75, 7.5)).toBe(true);
  });

  it("accepts a normal change and a first measurement", () => {
    expect(measurementJump("weight", 75, 74.2)).toBe(false);
    expect(measurementJump("weight", null, 75)).toBe(false);
    expect(measurementJump("photo", 1, 90)).toBe(false);
  });
});
