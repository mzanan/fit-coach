import { ConvexError, v } from "convex/values";
import { isCoachWriteTool } from "@/lib/ai/coachToolSpecs";
import { mcpReceiptKey } from "@/lib/mcp/tools";
import { mcpMutation, mcpQuery } from "./functions";
import { coachToday } from "./model/coachContext";
import { coachRead } from "./model/coachReads";
import { COACH_WRITES, guarded, runMemoryCommand } from "./model/coachWrites";
import { getProfile } from "./model/profiles";

export const read = mcpQuery({
  args: { tool: v.string(), input: v.any() },
  handler: async (ctx, { tool, input }) => {
    const today = coachToday(await getProfile(ctx, ctx.user._id));
    return await coachRead(ctx, ctx.user._id, today, tool, input ?? {});
  },
});

export const write = mcpMutation({
  args: {
    tool: v.string(),
    input: v.any(),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, { tool, input, idempotencyKey }) => {
    const key = async () =>
      idempotencyKey === undefined ? undefined : mcpReceiptKey(idempotencyKey);
    if (tool === "memory") {
      return await guarded(() =>
        runMemoryCommand(ctx, { input: input ?? {}, key }, true),
      );
    }
    if (!isCoachWriteTool(tool)) {
      throw new ConvexError(`Unknown write tool ${tool}.`);
    }
    const today = coachToday(await getProfile(ctx, ctx.user._id));
    return await guarded(() =>
      COACH_WRITES[tool](ctx, { today, input: input ?? {}, key }),
    );
  },
});
