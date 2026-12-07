import { v } from "convex/values";
import { z } from "zod";
import { userMutation } from "./functions";
import { receiptsWithKeyPrefix, withReceipt } from "./model/receipts";
import { changesOfReceipts, undoChanges } from "./model/undo";
import { parseInput } from "./model/validate";
import type { UserMutationCtx } from "./model/writeContext";

const runIdInput = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^:]+$/, "runId cannot contain ':'");

export async function undoCoachRun(ctx: UserMutationCtx, rawRunId: string) {
  const runId = parseInput(runIdInput, rawRunId);
  const outcome = await withReceipt(
    ctx,
    {
      key: `undo:${runId}`,
      tool: "undo_run",
      input: { runId },
      source: "app",
    },
    async () => {
      const receipts = await receiptsWithKeyPrefix(
        ctx,
        ctx.user._id,
        `coach:${runId}:`,
      );
      return await undoChanges(
        ctx,
        await changesOfReceipts(
          ctx,
          receipts.map((receipt) => receipt._id),
        ),
      );
    },
    (result) => !result.ok,
  );
  return outcome.replayed ? outcome.receipt : outcome.result;
}

export const undoRun = userMutation({
  args: { runId: v.string() },
  handler: async (ctx, { runId }) => undoCoachRun(ctx, runId),
});
