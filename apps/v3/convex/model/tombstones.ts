import type { AuditedTable } from "./history";
import { tableWriter } from "./tableWriter";
import type { UserMutationCtx } from "./writeContext";

export function isLive<T extends { deletedAt?: number }>(
  doc: T | null | undefined,
): doc is T {
  return doc !== null && doc !== undefined && doc.deletedAt === undefined;
}

export function firstLive<T extends { deletedAt?: number }>(
  docs: readonly T[],
): T | null {
  return docs.find((doc) => isLive(doc)) ?? null;
}

export function liveOnly<T extends { deletedAt?: number }>(
  docs: readonly T[],
): T[] {
  return docs.filter((doc) => isLive(doc));
}

export async function softDelete(
  ctx: UserMutationCtx,
  table: AuditedTable,
  id: string,
): Promise<void> {
  await tableWriter(ctx.db).patch(table, id, { deletedAt: Date.now() });
}
