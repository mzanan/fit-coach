import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setup, type Harness } from "./testing/harness.fixture";
import { asClerk, liveMealsOf, SECRET_MEAL } from "./testing/mcp.fixture";

const NOW = new Date("2026-03-03T12:00:00Z");
const YESTERDAY = "2026-03-02";
const TOMORROW = "2026-03-04";

afterEach(() => {
  vi.useRealTimers();
});

async function writeAsA(
  h: Harness,
  tool: string,
  input: Record<string, unknown>,
  idempotencyKey?: string,
) {
  return await h.t.mutation(api.mcp.write, {
    ...asClerk("A"),
    tool,
    input,
    idempotencyKey,
  });
}

async function dayRowOf(h: Harness, day: string) {
  return await h.t.run(
    async (ctx) =>
      (await ctx.db.query("days").collect()).find(
        (row) => row.userId === h.userAId && row.logicalDay === day,
      ) ?? null,
  );
}

describe("MCP writes on a past day", () => {
  it("closes yesterday with its steps and leaves today untouched", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    const result = await writeAsA(h, "close_day", {
      steps: 8421,
      day: YESTERDAY,
    });
    expect(result).toMatchObject({ logged: true, past_day: YESTERDAY });
    const yesterday = await dayRowOf(h, YESTERDAY);
    expect(yesterday?.steps).toBe(8421);
    expect(yesterday?.closedAt).toBeDefined();
    expect((await dayRowOf(h, "2026-03-03"))?.steps).toBeUndefined();
  });

  it("logs a meal, a measurement and a fatigue score on yesterday", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    await writeAsA(h, "log_estimated_meal", { ...SECRET_MEAL, day: YESTERDAY });
    await writeAsA(h, "log_measurement", {
      type: "weight",
      value: 76,
      day: YESTERDAY,
    });
    await writeAsA(h, "log_fatigue", {
      time_of_day: "morning",
      score: 4,
      sleep_hours: null,
      sleep_location: null,
      day: YESTERDAY,
    });
    const meals = await liveMealsOf(h, h.userAId);
    expect(meals.map((meal) => meal.logicalDay)).toEqual([YESTERDAY]);
    const days = await h.t.run(async (ctx) => ({
      measurements: (await ctx.db.query("bodyMeasurements").collect())
        .filter((row) => row.userId === h.userAId)
        .map((row) => row.logicalDay),
      fatigue: (await ctx.db.query("fatigueLogs").collect())
        .filter((row) => row.userId === h.userAId)
        .map((row) => row.logicalDay),
    }));
    expect(days).toEqual({ measurements: [YESTERDAY], fatigue: [YESTERDAY] });
  });

  it("refuses a future day without writing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    const result = await writeAsA(h, "close_day", {
      steps: 5000,
      day: TOMORROW,
    });
    expect(result).toMatchObject({ logged: false });
    expect(await dayRowOf(h, TOMORROW)).toBeNull();
  });

  it("treats the same key on another day as another entry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    await writeAsA(h, "log_estimated_meal", SECRET_MEAL, "juice:1");
    await writeAsA(
      h,
      "log_estimated_meal",
      { ...SECRET_MEAL, day: YESTERDAY },
      "juice:1",
    );
    const meals = await liveMealsOf(h, h.userAId);
    expect(meals.map((meal) => meal.logicalDay).sort()).toEqual([
      YESTERDAY,
      "2026-03-03",
    ]);
  });

  it("replays a past-day write retried after midnight instead of duplicating it", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    const input = { ...SECRET_MEAL, day: YESTERDAY };
    const first = await writeAsA(h, "log_estimated_meal", input, "md:1");
    vi.setSystemTime(new Date("2026-03-04T12:00:00Z"));
    const retried = await writeAsA(h, "log_estimated_meal", input, "md:1");
    expect(retried).toEqual(first);
    expect(await liveMealsOf(h, h.userAId)).toHaveLength(1);
  });

  it("keeps a closed day's notes when it is closed again with only steps", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    await writeAsA(h, "close_day", {
      steps: 9000,
      notes: "knee sore",
      day: YESTERDAY,
    });
    await writeAsA(h, "close_day", { steps: 7000, day: YESTERDAY });
    const row = await dayRowOf(h, YESTERDAY);
    expect(row?.steps).toBe(7000);
    expect(row?.notes).toBe("knee sore");
  });

  it("checks a backfilled measurement against the first later value", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    await writeAsA(h, "log_measurement", { type: "weight", value: 77 });
    const typo = await writeAsA(h, "log_measurement", {
      type: "weight",
      value: 7.7,
      day: YESTERDAY,
    });
    expect(typo).toMatchObject({ logged: false });
    const rows = await h.t.run(async (ctx) =>
      (await ctx.db.query("bodyMeasurements").collect()).filter(
        (row) => row.userId === h.userAId,
      ),
    );
    expect(rows.map((row) => row.logicalDay)).toEqual(["2026-03-03"]);
  });

  it("stores no day summary for a past-day meal when there are no targets", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    const summary = await h.t.query(internal.coach.turns.daySummary, {
      userId: h.userAId,
      pastDay: YESTERDAY,
    });
    expect(summary).toBeNull();
  });

  it("checks a backfill against the newest reading of the nearest valued day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    await writeAsA(h, "log_measurement", {
      type: "weight",
      value: null,
      day: "2025-09-01",
    });
    await writeAsA(h, "log_measurement", { type: "weight", value: 7.7 });
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    await writeAsA(h, "log_measurement", {
      type: "weight",
      value: 77,
      confirmed: true,
    });
    const close = await writeAsA(h, "log_measurement", {
      type: "weight",
      value: 77.2,
      day: YESTERDAY,
    });
    expect(close).toMatchObject({ logged: true });
    const typo = await writeAsA(h, "log_measurement", {
      type: "weight",
      value: 7.72,
      day: "2026-03-01",
    });
    expect(typo).toMatchObject({ logged: false });
  });

  it("keeps notes on a null note and clears them on an empty one", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const h = await setup();
    await writeAsA(h, "close_day", {
      steps: 9000,
      notes: "knee",
      day: YESTERDAY,
    });
    await writeAsA(h, "close_day", {
      steps: 8000,
      notes: null,
      day: YESTERDAY,
    });
    expect((await dayRowOf(h, YESTERDAY))?.notes).toBe("knee");
    await writeAsA(h, "close_day", { steps: 8000, notes: "", day: YESTERDAY });
    expect((await dayRowOf(h, YESTERDAY))?.notes ?? null).toBeNull();
  });
});
