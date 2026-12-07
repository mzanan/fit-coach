import type { DatabaseWriter } from "../_generated/server";

type Fields = Record<string, unknown>;

export interface TableWriter {
  normalizeId(table: string, id: string): string | null;
  get(table: string, id: string): Promise<Fields | null>;
  patch(table: string, id: string, value: Fields): Promise<void>;
  replace(table: string, id: string, value: Fields): Promise<void>;
}

export function tableWriter(db: DatabaseWriter): TableWriter {
  return db as unknown as TableWriter;
}
