import type { ChatImportReport } from "../../convex/model/legacyChat";
import { toBatches } from "./batches";
import { exchangeKey, mapCoachHistory } from "./chatMappers";
import type { ConvexCall, ConvexPage } from "./convexCli";
import type { ImportContext, TableResult } from "./importUser";
import type { LegacyReader } from "./reader";
import { SOURCES } from "./sources";

export const CHAT_TABLE = "coachMessages";
export const CHAT_BATCH_MAX_EXCHANGES = 25;

export async function readCoachHistory(reader: LegacyReader, userId: string) {
  return mapCoachHistory(await reader.all(SOURCES.coachMessages, userId));
}

export async function importedChatIds(
  call: ConvexCall,
  userId: string,
): Promise<Set<string>> {
  const ids = new Set<string>();
  let cursor: string | null = null;
  for (;;) {
    const result: ConvexPage<string> = await call<ConvexPage<string>>(
      "chatLegacyIdsPage",
      { userId, paginationOpts: { numItems: 200, cursor } },
    );
    for (const id of result.page) ids.add(id);
    if (result.isDone) return ids;
    cursor = result.continueCursor;
  }
}

export async function importCoachChat(
  ctx: ImportContext,
): Promise<TableResult> {
  const history = await readCoachHistory(ctx.reader, ctx.users.legacyUserId);
  const { ignored } = history;
  ctx.log(
    `${CHAT_TABLE}: ${history.legacyIds.length} messages in ${history.exchanges.length} exchanges; ignored ${ignored.notGenerated} not generated, ${ignored.streaming} streaming, ${ignored.empty} empty`,
  );
  if (history.clipped.length)
    ctx.log(
      `${CHAT_TABLE}: trimmed oversized text or tool values in ${history.clipped.length} messages: ${history.clipped.join(", ")}`,
    );
  for (const row of history.plainText)
    ctx.log(`${CHAT_TABLE}: ${row.key} imported as plain text: ${row.reason}`);

  const { batches, rejected } = toBatches(history.exchanges, exchangeKey, {
    maxRows: CHAT_BATCH_MAX_EXCHANGES,
  });
  const result: TableResult = {
    table: CHAT_TABLE,
    rows: history.legacyIds.length,
    inserted: 0,
    adopted: 0,
    updated: 0,
    unchanged: 0,
    skipped: [...rejected],
    unresolved: [],
  };
  for (const rows of batches) {
    const report = await ctx.call<ChatImportReport>("importChatHistory", {
      userId: ctx.users.userId,
      rows,
    });
    result.inserted += report.inserted;
    result.unchanged += report.unchanged;
    result.skipped.push(...report.skipped);
  }
  return result;
}
