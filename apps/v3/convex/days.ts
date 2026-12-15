import { ConvexError, v } from "convex/values";
import { z } from "zod";
import { dayString } from "@/lib/validation";
import { userMutation, userQuery, userWrite } from "./functions";
import { findDay } from "./model/days";
import { ensureDay } from "./model/meals";
import { writeOnce } from "./model/receipts";
import { liveOnly } from "./model/tombstones";
import { parseInput } from "./model/validate";

const WEEK_SPAN_MAX = 62;

const closeInput = z.object({
  day: dayString,
  steps: z.number().int().min(0).max(100000).nullable(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const get = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => await findDay(ctx.db, ctx.user._id, day),
});

export const range = userQuery({
  args: { fromDay: v.string(), toDay: v.string() },
  handler: async (ctx, { fromDay, toDay }) => {
    const rows = liveOnly(
      await ctx.db
        .query("days")
        .withIndex("by_user_day", (q) =>
          q
            .eq("userId", ctx.user._id)
            .gte("logicalDay", fromDay)
            .lte("logicalDay", toDay),
        )
        .take(WEEK_SPAN_MAX + 1),
    );
    if (rows.length > WEEK_SPAN_MAX) {
      throw new ConvexError(`Ask for at most ${WEEK_SPAN_MAX} days at a time.`);
    }
    return rows;
  },
});

export const ensure = userMutation({
  args: { day: v.string() },
  handler: async (ctx, args) =>
    await ensureDay(ctx, parseInput(dayString, args.day)),
});

export const closeWrite = userWrite({
  args: {
    day: v.string(),
    steps: v.union(v.number(), v.null()),
    notes: v.optional(v.union(v.string(), v.null())),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const input = parseInput(closeInput, {
      day: args.day,
      steps: args.steps,
      notes: args.notes,
    });
    return await writeOnce(
      ctx,
      {
        idempotencyKey: args.idempotencyKey,
        tool: "close_day",
        input: {
          day: input.day,
          steps: input.steps,
          notes: input.notes,
        },
      },
      async () => {
        const day = await ensureDay(ctx, input.day);
        await ctx.db.patch("days", day._id, {
          steps: input.steps ?? undefined,
          notes:
            input.notes === undefined ? day.notes : input.notes || undefined,
          ...(day.closedAt ? {} : { closedAt: Date.now() }),
        });
        const saved = await findDay(ctx.db, ctx.user._id, input.day);
        if (!saved) throw new ConvexError("Failed to close day");
        return saved;
      },
    );
  },
});

export const close = userMutation(closeWrite);
