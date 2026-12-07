import { v } from "convex/values";
import { fatigueLogInput } from "@/lib/bodyInputs";
import { todayLogicalDay } from "@/lib/dates";
import { dayString } from "@/lib/validation";
import { userMutation, userQuery, userWrite } from "./functions";
import { fatigueAverageSince } from "./model/body";
import { parseInput } from "./model/validate";
import { dayConfigOf, getProfile } from "./model/profiles";
import { writeOnce } from "./model/receipts";
import { firstLive, liveOnly } from "./model/tombstones";

const nullableNumber = v.optional(v.union(v.number(), v.null()));

export const saveWrite = userWrite({
  args: {
    timeOfDay: v.string(),
    score: nullableNumber,
    sleepHours: nullableNumber,
    sleepLocation: v.optional(v.union(v.string(), v.null())),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const input = parseInput(fatigueLogInput, {
      time_of_day: args.timeOfDay,
      score: args.score ?? null,
      sleep_hours: args.sleepHours ?? null,
      sleep_location: args.sleepLocation ?? null,
    });
    return await writeOnce(
      ctx,
      { idempotencyKey: args.idempotencyKey, tool: "log_fatigue", input },
      async () => {
        const userId = ctx.user._id;
        const logicalDay = todayLogicalDay(
          dayConfigOf(await getProfile(ctx, userId)),
        );
        const now = Date.now();
        const existing = firstLive(
          await ctx.db
            .query("fatigueLogs")
            .withIndex("by_user_day_time", (q) =>
              q
                .eq("userId", userId)
                .eq("logicalDay", logicalDay)
                .eq("timeOfDay", input.time_of_day),
            )
            .collect(),
        );
        if (existing) {
          await ctx.db.patch("fatigueLogs", existing._id, {
            score: input.score ?? existing.score,
            sleepHours: input.sleep_hours ?? existing.sleepHours,
            sleepLocation: input.sleep_location ?? existing.sleepLocation,
            createdAt: now,
          });
          return existing._id;
        }
        return await ctx.db.insert("fatigueLogs", {
          userId,
          createdAt: now,
          logicalDay,
          timeOfDay: input.time_of_day,
          score: input.score ?? undefined,
          sleepHours: input.sleep_hours ?? undefined,
          sleepLocation: input.sleep_location ?? undefined,
        });
      },
    );
  },
});

export const save = userMutation(saveWrite);

export const day = userQuery({
  args: { day: v.string() },
  handler: async (ctx, args) => {
    const logicalDay = parseInput(dayString, args.day);
    const rows = await ctx.db
      .query("fatigueLogs")
      .withIndex("by_user_day_time", (q) =>
        q.eq("userId", ctx.user._id).eq("logicalDay", logicalDay),
      )
      .collect();
    return liveOnly(rows).map((row) => ({
      logicalDay: row.logicalDay,
      timeOfDay: row.timeOfDay,
      score: row.score ?? null,
      sleepHours: row.sleepHours ?? null,
      sleepLocation: row.sleepLocation ?? null,
    }));
  },
});

export const recentAverage = userQuery({
  args: { since: v.string() },
  handler: async (ctx, { since }) =>
    fatigueAverageSince(ctx, ctx.user._id, parseInput(dayString, since)),
});
