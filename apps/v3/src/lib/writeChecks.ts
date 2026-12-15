export const MEASUREMENT_JUMP_LIMITS: Record<string, number> = {
  weight: 5,
  waist: 8,
};

export interface LoggedMeal {
  id: string;
  name: string;
  category: string;
  catalog_item_id: string | null;
}

export type MealCandidate =
  | { category: string; catalogItemId: string }
  | { category: string; name: string };

export interface NeedsConfirmation {
  logged: false;
  needs_confirmation: true;
  error: string;
}

function sameName(a: string, b: string): boolean {
  const normalize = (text: string) => text.toLocaleLowerCase().replace(/\s+/gu, " ").trim();
  return normalize(a) === normalize(b);
}

export function duplicateMeal(logged: readonly LoggedMeal[], candidate: MealCandidate): LoggedMeal | undefined {
  return logged.find(
    (meal) =>
      meal.category === candidate.category &&
      ("catalogItemId" in candidate
        ? meal.catalog_item_id === candidate.catalogItemId
        : sameName(meal.name, candidate.name)),
  );
}

export function measurementJump(type: string, previous: number | null | undefined, value: number | null): boolean {
  const limit = MEASUREMENT_JUMP_LIMITS[type];
  if (limit === undefined || previous == null || value == null) return false;
  return Math.abs(value - previous) > limit;
}

export function duplicateMealCheck(meal: LoggedMeal): NeedsConfirmation {
  return {
    logged: false,
    needs_confirmation: true,
    error: `${meal.name} is already logged as ${meal.category} today (meal id ${meal.id}). Nothing was saved. If the user only repeated or confirmed it, tell them it was already logged. Only if they say they ate it a second time, call again with confirmed true.`,
  };
}

export function measurementJumpCheck(type: string, previous: number, value: number): NeedsConfirmation {
  return {
    logged: false,
    needs_confirmation: true,
    error: `A ${type} of ${value} is far from the last one logged (${previous}). Nothing was saved. Ask the user to confirm the number; call again with confirmed true only after they confirm it.`,
  };
}

export const CLOSED_DAY_NOTE =
  "That day was already closed; this entry was still saved and that day's totals changed. Mention it to the user.";
