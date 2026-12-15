import { ConvexError, v } from "convex/values";
import { isCoachWriteTool, MEMORY_TOOL } from "@/lib/ai/coachToolSpecs";
import { mcpReceiptKey } from "@/lib/mcp/tools";
import { resolveWriteDay, splitWriteDay } from "@/lib/writeDay";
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
    const today = coachToday(await getProfile(ctx, ctx.user._id));
    const target = resolveWriteDay(splitWriteDay(input).day, today);
    const scope = target.ok ? target.day : today;
    const key = async () =>
      idempotencyKey === undefined
        ? undefined
        : mcpReceiptKey(scope, idempotencyKey);
    if (tool === MEMORY_TOOL) {
      return await guarded(() =>
        runMemoryCommand(ctx, { input: input ?? {}, key }, true),
      );
    }
    if (!isCoachWriteTool(tool)) {
      throw new ConvexError(`Unknown write tool ${tool}.`);
    }
    return await guarded(() =>
      COACH_WRITES[tool](ctx, { today, input: input ?? {}, key }),
    );
  },
});
