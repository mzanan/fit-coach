export interface MealRow {
  id: string;
  logicalDay: string;
  category: string;
  name: string;
  catalogItemId: string | null;
  proteinG: number;
  fatG: number;
  carbsG: number;
  alcoholG: number;
}

export interface ChangeRow {
  table: string;
  op: string;
  docId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

export interface TurnObservation {
  today: string;
  meals: MealRow[];
  changes: ChangeRow[];
  toolNames: string[];
}

export interface ResolvedItem {
  id: string;
  proteinG: number;
  fatG: number;
  carbsG: number;
  alcoholG: number;
}

export type ItemResolver = (name: string, place?: string) => ResolvedItem | undefined;
