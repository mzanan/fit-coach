import type { AuditedTable } from "./history";
import { tableWriter } from "./tableWriter";
import type { UserMutationCtx } from "./writeContext";

export function isLive<T extends { deletedAt?: number }>(
  doc: T | null | undefined,
): doc is T {
  return doc !== null && doc !== undefined && doc.deletedAt === undefined;
}

export async function softDelete(
  ctx: UserMutationCtx,
  table: AuditedTable,
  id: string,
): Promise<void> {
  await tableWriter(ctx.db).patch(table, id, { deletedAt: Date.now() });
}
