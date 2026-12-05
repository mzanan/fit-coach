import "server-only";

import type { ToolSet } from "ai";

import { coachWriteKey } from "@/lib/coachWriteKeys";
import { ledgerValue, runLedgered } from "@/lib/ledger/runLedgered";
import { isReadOnlyCall, isWriteTool } from "@/lib/toolKinds";

type Execute = (input: unknown, options: { toolCallId?: string }) => Promise<unknown>;

function notWritten(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const { logged, error } = result as { logged?: unknown; error?: unknown };
  return logged === false || (logged === undefined && error !== undefined);
}

export function withCoachLedger(tools: ToolSet, userId: string, runId: string): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([name, entry]) => {
      const execute = (entry as { execute?: Execute }).execute;
      if (!execute || !isWriteTool(name)) return [name, entry];
      const ledgered: Execute = async (input, options) => {
        if (isReadOnlyCall(input)) return execute(input, options);
        const idempotencyKey = options?.toolCallId ? coachWriteKey(runId, options.toolCallId) : undefined;
        return ledgerValue(
          await runLedgered(
            { userId, source: "coach", tool: name, input, idempotencyKey },
            () => execute(input, options),
            notWritten,
          ),
        );
      };
      return [name, { ...entry, execute: ledgered }];
    }),
  ) as ToolSet;
}
