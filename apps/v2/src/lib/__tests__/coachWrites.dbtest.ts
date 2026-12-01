import { and, eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => {}, unstable_cache: <T>(fn: T) => fn, revalidateTag: () => {} }));

import { withCoachLedger } from "@/lib/ai/coachLedger";
import { answerOf, parseToolParts } from "@/lib/ai/historyParts";
import { buildCoachTools } from "@/lib/ai/coachTools";
import { undoableMessageIds, undoCoachMessage } from "@/lib/data/writeUndo";
import { db, schema } from "@/lib/db";
import { runWithDbContext } from "@/lib/db/context";
import type { Profile } from "@/lib/db/schema";
import { UNDONE_NOTE } from "@/lib/writeUndo";

const owner = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
const userId = `dbtest-w-${crypto.randomUUID()}`;
const runId = `run-${crypto.randomUUID()}`;
const workoutRunId = `run-${crypto.randomUUID()}`;
const day = "2026-11-19";
const profile = { user_id: userId, timezone: "Asia/Ho_Chi_Minh", day_cutoff_hour: 4 } as unknown as Profile;

const asUser = <T>(fn: () => T | PromiseLike<T>) => runWithDbContext({ userId, source: "app" }, fn);

type Run = (input: unknown, options: { toolCallId: string; messages: [] }) => Promise<Record<string, unknown>>;

function coachTool(name: string, run = runId): Run {
  const tools = withCoachLedger(buildCoachTools(userId, profile, day, true), userId, run);
  const execute = tools[name]?.execute as unknown as Run;
  return (input, options) => asUser(() => execute(input, options));
}

const call = (id: string) => ({ toolCallId: id, messages: [] as [] });
const pho = { name: "Phở bò", category: "dinner", protein_g: 30, fat_g: 10, carbs_g: 60, alcohol_g: 0 };

async function mealCount(): Promise<number> {
  const rows = await asUser(() => db.select().from(schema.meals).where(eq(schema.meals.user_id, userId)));
  return rows.length;
}

beforeAll(async () => {
  if (process.env.DB_TESTS !== "1") throw new Error("Set DB_TESTS=1 and point .env.local at a dev database");
  await owner.connect();
  await owner.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, $1, $2, true, now(), now())`,
    [userId, `${userId}@dbtest.local`],
  );
  await owner.query(`insert into profiles (user_id, created_at, updated_at) values ($1, now(), now())`, [userId]);
  await owner.query(
    `insert into coach_messages (id, user_id, role, content, tool_parts, created_at) values ($1, $2, 'assistant', 'Logged (aprox) Phở bò', $3, now() - interval '1 minute')`,
    [runId, userId, JSON.stringify([{ role: "assistant", content: "Anoté el phở." }])],
  );
  await owner.query(
    `insert into coach_messages (id, user_id, role, content, created_at) values ($1, $2, 'assistant', 'Logged Upper A', now() - interval '1 minute')`,
    [workoutRunId, userId],
  );
});

afterAll(async () => {
  await owner.query(`delete from "user" where id = $1`, [userId]);
  await owner.end();
});

describe("coach write checks", () => {
  it("replays a repeated tool call instead of writing twice", async () => {
    const log = coachTool("log_estimated_meal");
    expect((await log(pho, call("t1"))).logged).toBe(true);
    expect((await log(pho, call("t1"))).logged).toBe(true);
    expect(await mealCount()).toBe(1);
  });

  it("asks before logging the same meal again the same day", async () => {
    const log = coachTool("log_estimated_meal");
    const repeated = await log(pho, call("t2"));
    expect(repeated).toMatchObject({ logged: false, needs_confirmation: true });
    expect(await mealCount()).toBe(1);
    expect((await log({ ...pho, confirmed: true }, call("t3"))).logged).toBe(true);
    expect(await mealCount()).toBe(2);
  });

  it("asks before saving a weight far from the last one", async () => {
    const log = coachTool("log_measurement");
    expect((await log({ type: "weight", value: 75 }, call("t4"))).logged).toBe(true);
    expect(await log({ type: "weight", value: 7.5 }, call("t5"))).toMatchObject({ needs_confirmation: true });
  });
});

describe("undo a coach message", () => {
  it("removes everything the message saved and marks it in the chat", async () => {
    const since = new Date(Date.now() - 10 * 60 * 1000);
    expect((await asUser(() => undoableMessageIds(userId, [runId], since))).has(runId)).toBe(true);
    const result = await asUser(() => undoCoachMessage(userId, runId));
    expect(result.ok).toBe(true);
    expect(await mealCount()).toBe(0);
    const measurements = await asUser(() =>
      db.select().from(schema.body_measurements).where(eq(schema.body_measurements.user_id, userId)),
    );
    expect(measurements).toHaveLength(0);
    const [message] = await asUser(() =>
      db
        .select({ content: schema.coach_messages.content, tool_parts: schema.coach_messages.tool_parts })
        .from(schema.coach_messages)
        .where(and(eq(schema.coach_messages.id, runId), eq(schema.coach_messages.user_id, userId))),
    );
    expect(message.content.endsWith(UNDONE_NOTE)).toBe(true);
    expect(answerOf(parseToolParts(message.tool_parts) ?? [])).toBe(`Anoté el phở.\n\n${UNDONE_NOTE}`);
    expect((await asUser(() => undoableMessageIds(userId, [runId], since))).has(runId)).toBe(false);
  });

  it("does not undo twice", async () => {
    expect(await asUser(() => undoCoachMessage(userId, runId))).toEqual({ ok: false, reason: "done" });
  });
});

describe("undo a coach workout after the user added sets", () => {
  async function setCount(): Promise<number> {
    const rows = await asUser(() =>
      db.select().from(schema.workout_sets).where(eq(schema.workout_sets.user_id, userId)),
    );
    return rows.length;
  }

  it("refuses instead of cascading the user's own sets away", async () => {
    const session = { session_type: "Upper A", exercises: [{ name: "Bench press", sets: [{ reps: 8, weight: 60 }] }] };
    expect((await coachTool("log_workout_session", workoutRunId)(session, call("w1"))).logged).toBe(true);
    const [exercise] = await asUser(() =>
      db
        .select({ id: schema.workout_exercises.id })
        .from(schema.workout_exercises)
        .where(eq(schema.workout_exercises.user_id, userId)),
    );
    await asUser(() =>
      db
        .insert(schema.workout_sets)
        .values({ id: crypto.randomUUID(), exercise_id: exercise.id, user_id: userId, set_index: 2, reps: 8, weight: 60 }),
    );
    expect(await setCount()).toBe(2);
    expect(await asUser(() => undoCoachMessage(userId, workoutRunId))).toEqual({ ok: false, reason: "changed" });
    expect(await setCount()).toBe(2);
  });
});
