import { v } from "convex/values";
import {
  MEASUREMENTS_LIST_MAX,
  measurementInput,
  measurementsFormInput,
  measurementTypeSchema,
} from "@/lib/bodyInputs";
import { todayLogicalDay } from "@/lib/dates";
import { userMutation, userQuery, userWrite } from "./functions";
import { latestMeasurement } from "./model/body";
import { parseInput } from "./model/validate";
import { dayConfigOf, getProfile } from "./model/profiles";
import { writeOnce } from "./model/receipts";
import { isLive } from "./model/tombstones";
import type { UserMutationCtx } from "./model/writeContext";

async function todayOf(ctx: UserMutationCtx): Promise<string> {
  return todayLogicalDay(dayConfigOf(await getProfile(ctx, ctx.user._id)));
}

async function insertMeasurement(
  ctx: UserMutationCtx,
  type: string,
  value: number | null,
  logicalDay: string,
) {
  await ctx.db.insert("bodyMeasurements", {
    userId: ctx.user._id,
    createdAt: Date.now(),
    type,
    value: value ?? undefined,
    logicalDay,
  });
  return { type, value, logicalDay };
}

export const logWrite = userWrite({
  args: {
    type: v.string(),
    value: v.optional(v.union(v.number(), v.null())),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, { idempotencyKey, ...args }) => {
    const input = parseInput(measurementInput, args);
    return await writeOnce(
      ctx,
      { idempotencyKey, tool: "log_measurement", input },
      async () =>
        insertMeasurement(ctx, input.type, input.value, await todayOf(ctx)),
    );
  },
});

export const log = userMutation(logWrite);

export const logMeasurements = userMutation({
  args: {
    waist: v.optional(v.union(v.number(), v.null())),
    weight: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const { waist, weight } = parseInput(measurementsFormInput, args);
    const today = await todayOf(ctx);
    if (waist != null) await insertMeasurement(ctx, "waist", waist, today);
    if (weight != null) await insertMeasurement(ctx, "weight", weight, today);
  },
});

export const latest = userQuery({
  args: { type: v.string() },
  handler: async (ctx, { type }) =>
    latestMeasurement(
      ctx,
      ctx.user._id,
      parseInput(measurementTypeSchema, type),
    ),
});

export const list = userQuery({
  args: { type: v.string(), limit: v.number() },
  handler: async (ctx, args) => {
    const type = parseInput(measurementTypeSchema, args.type);
    const limit = Math.min(
      Math.max(Math.floor(args.limit), 1),
      MEASUREMENTS_LIST_MAX,
    );
    const rows = [];
    for await (const row of ctx.db
      .query("bodyMeasurements")
      .withIndex("by_user_type_day", (q) =>
        q.eq("userId", ctx.user._id).eq("type", type),
      )
      .order("desc")) {
      if (!isLive(row)) continue;
      if (
        rows.length >= limit &&
        row.logicalDay < rows[rows.length - 1].logicalDay
      )
        break;
      rows.push(row);
    }
    return rows
      .sort(
        (a, b) =>
          b.logicalDay.localeCompare(a.logicalDay) || b.createdAt - a.createdAt,
      )
      .slice(0, limit)
      .map((row) => ({
        id: row._id,
        type: row.type,
        value: row.value ?? null,
        logicalDay: row.logicalDay,
      }));
  },
});
