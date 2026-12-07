import { ConvexError, v } from "convex/values";
import { dayString } from "@/lib/validation";
import { userMutation, userQuery } from "./functions";
import { exerciseResolver } from "./model/exerciseCatalog";
import { requireLiveOwned } from "./model/ownership";
import {
  listRoutineExercises,
  listSlots,
  routineExerciseInput,
  slotInput,
  todaysRoutine,
} from "./model/routine";
import { firstLive, liveOnly, softDelete } from "./model/tombstones";
import { parseInput } from "./model/validate";
import { getOrCreateWorkout } from "./model/workouts";
import { newKeys } from "./model/embeddedKeys";

const nullableNumber = v.union(v.number(), v.null());

export const slots = userQuery({
  args: {},
  handler: async (ctx) => listSlots(ctx, ctx.user._id),
});

export const exercises = userQuery({
  args: { label: v.string() },
  handler: async (ctx, { label }) =>
    listRoutineExercises(ctx, ctx.user._id, label),
});

export const today = userQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) =>
    todaysRoutine(ctx, ctx.user._id, parseInput(dayString, day, "day")),
});

export const saveSlot = userMutation({
  args: { weekday: v.number(), label: v.string() },
  handler: async (ctx, args) => {
    const { weekday, label } = parseInput(slotInput, args, "routine slot");
    const userId = ctx.user._id;
    const existing = firstLive(
      await ctx.db
        .query("routineSlots")
        .withIndex("by_user_weekday", (q) =>
          q.eq("userId", userId).eq("weekday", weekday),
        )
        .collect(),
    );
    if (!existing) {
      await ctx.db.insert("routineSlots", {
        userId,
        createdAt: Date.now(),
        weekday,
        label,
      });
      return;
    }
    if (existing.label === label) return;
    await ctx.db.patch("routineSlots", existing._id, { label });
    const stillUsed = (await listSlots(ctx, userId)).some(
      (slot) => slot.label === existing.label,
    );
    if (stillUsed) return;
    const renamed = liveOnly(
      await ctx.db
        .query("routineExercises")
        .withIndex("by_user_label", (q) =>
          q.eq("userId", userId).eq("label", existing.label),
        )
        .collect(),
    );
    const now = Date.now();
    for (const exercise of renamed) {
      await ctx.db.patch("routineExercises", exercise._id, {
        label,
        updatedAt: now,
      });
    }
  },
});

export const deleteSlot = userMutation({
  args: { weekday: v.number() },
  handler: async (ctx, { weekday }) => {
    const rows = await ctx.db
      .query("routineSlots")
      .withIndex("by_user_weekday", (q) =>
        q.eq("userId", ctx.user._id).eq("weekday", weekday),
      )
      .collect();
    for (const slot of liveOnly(rows)) {
      await softDelete(ctx, "routineSlots", slot._id);
    }
  },
});

export const saveExercise = userMutation({
  args: {
    id: v.optional(v.id("routineExercises")),
    label: v.string(),
    name: v.string(),
    exerciseCatalogId: v.optional(v.union(v.string(), v.null())),
    sort: v.optional(v.number()),
    targetSets: v.optional(v.number()),
    targetReps: v.optional(v.number()),
    currentWeight: v.optional(nullableNumber),
    perSide: v.optional(v.boolean()),
    incrementKg: v.optional(v.number()),
  },
  handler: async (ctx, { id, exerciseCatalogId, ...fields }) => {
    const input = parseInput(routineExerciseInput, fields, "routine exercise");
    const resolved = await exerciseResolver(ctx)(input.name, exerciseCatalogId);
    const now = Date.now();
    const values = {
      label: input.label,
      name: resolved.name,
      exerciseCatalogId: resolved.catalogId ?? undefined,
      sort: input.sort ?? 0,
      targetSets: input.targetSets ?? 3,
      targetReps: input.targetReps ?? 8,
      currentWeight: input.currentWeight ?? undefined,
      perSide: input.perSide ?? false,
      incrementKg: input.incrementKg ?? 2.5,
      updatedAt: now,
    };
    if (id) {
      await requireLiveOwned(ctx, id, ctx.user._id);
      await ctx.db.patch("routineExercises", id, values);
      return id;
    }
    return await ctx.db.insert("routineExercises", {
      userId: ctx.user._id,
      createdAt: now,
      active: true,
      ...values,
    });
  },
});

export const deleteExercise = userMutation({
  args: { id: v.id("routineExercises") },
  handler: async (ctx, { id }) => {
    await requireLiveOwned(ctx, id, ctx.user._id);
    await softDelete(ctx, "routineExercises", id);
  },
});

export const reorderExercises = userMutation({
  args: {
    order: v.array(
      v.object({ id: v.id("routineExercises"), sort: v.number() }),
    ),
  },
  handler: async (ctx, { order }) => {
    if (order.length === 0) throw new ConvexError("Nothing to reorder");
    for (const { id, sort } of order) {
      if (!Number.isInteger(sort) || sort < 0)
        throw new ConvexError("Invalid sort");
      await requireLiveOwned(ctx, id, ctx.user._id);
      await ctx.db.patch("routineExercises", id, { sort });
    }
  },
});

export const startFromRoutine = userMutation({
  args: { day: v.string() },
  handler: async (ctx, { day }) => {
    const logicalDay = parseInput(dayString, day, "day");
    const routine = await todaysRoutine(ctx, ctx.user._id, logicalDay);
    if (!routine.label || routine.exercises.length === 0) {
      return { ok: false as const, error: "No routine set for today" };
    }
    const created = await getOrCreateWorkout(ctx, logicalDay, routine.label);
    const workout = await ctx.db.get("workouts", created.id);
    if (workout && workout.exercises.length === 0) {
      const resolve = exerciseResolver(ctx);
      const added = [];
      const keys = newKeys(routine.exercises.length);
      for (const [sort, exercise] of routine.exercises.entries()) {
        const resolved = await resolve(exercise.name);
        added.push({
          key: keys[sort],
          name: resolved.name,
          sort,
          exerciseCatalogId: resolved.catalogId ?? undefined,
          sets: [],
        });
      }
      await ctx.db.patch("workouts", workout._id, { exercises: added });
    }
    return { ok: true as const, workoutId: created.id };
  },
});
