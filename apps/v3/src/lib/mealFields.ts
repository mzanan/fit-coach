interface MacroSource {
  proteinG?: number | null;
  fatG?: number | null;
  carbsG?: number | null;
  alcoholG?: number;
}

export function macrosOf<T extends MacroSource>(source: T) {
  return {
    protein_g: source.proteinG as T["proteinG"],
    fat_g: source.fatG as T["fatG"],
    carbs_g: source.carbsG as T["carbsG"],
    alcohol_g: source.alcoholG as T["alcoholG"],
  };
}

export function fatQualityOf(value: string): "clean" | "oily" | undefined {
  return value === "clean" || value === "oily" ? value : undefined;
}
