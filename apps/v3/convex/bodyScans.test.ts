import { describe, expect, it } from "vitest";
import { noonOfDayMs, scanDateMs } from "@/lib/bodyInputs";
import { api, internal } from "./_generated/api";
import {
  daysAgo,
  insertMeal,
  insertScanAt,
  insertWorkout,
  scanInputOf,
  todayOfDefaults,
} from "./testing/body.fixture";
import { setup } from "./testing/harness.fixture";

describe("bodyScans", () => {
  it("returns recent adherence and no scans before the first scan", async () => {
    const h = await setup();
    await insertMeal(h, h.userAId, daysAgo(1), 120);
    const overview = await h.asA.query(api.bodyScans.overview, {
      today: todayOfDefaults(),
    });
    expect(overview.latest).toBeNull();
    expect(overview.adherence.days).toBe(14);
    expect(overview.adherence.daysLogged).toBe(1);
    expect(overview.adherence.avgProtein).toBe(120);
    expect(overview.daily).toHaveLength(14);
  });

  it("computes the delta between the last two scans and adherence since the previous one", async () => {
    const h = await setup();
    await insertScanAt(h, h.userAId, noonOfDayMs(daysAgo(10)), 80);
    await insertScanAt(h, h.userAId, noonOfDayMs(daysAgo(2)), 78.5);
    await insertMeal(h, h.userAId, daysAgo(5));
    await insertMeal(h, h.userAId, daysAgo(20));
    await insertWorkout(h, h.userAId, daysAgo(4));
    const overview = await h.asA.query(api.bodyScans.overview, {
      today: todayOfDefaults(),
    });
    expect(overview.latest?.weightKg).toBe(78.5);
    expect(overview.previous?.weightKg).toBe(80);
    expect(overview.delta).toMatchObject({ days: 8, weightKg: -1.5 });
    expect(overview.history.map((scan) => scan.weightKg)).toEqual([80, 78.5]);
    expect(overview.adherence).toMatchObject({
      days: 11,
      daysLogged: 1,
      workouts: 1,
    });
  });

  it("lists recent scans newest first and skips tombstoned ones", async () => {
    const h = await setup();
    await insertScanAt(h, h.userAId, 1_000, 70);
    const deleted = await insertScanAt(h, h.userAId, 3_000, 72);
    await insertScanAt(h, h.userAId, 2_000, 71);
    await h.t.run((ctx) =>
      ctx.db.patch("bodyScans", deleted, { deletedAt: 1 }),
    );
    const recent = await h.asA.query(api.bodyScans.recent, { limit: 5 });
    expect(recent.map((scan) => scan.weightKg)).toEqual([71, 70]);
    expect(await h.asA.query(api.bodyScans.latestTakenAt, {})).toBe(2_000);
  });

  it("saves a new scan and reports a duplicate for the same moment", async () => {
    const h = await setup();
    const scan = scanInputOf("2026-11-01T08:30");
    const first = await h.asA.mutation(api.bodyScans.commit, { scan });
    expect(first.status).toBe("saved");
    const second = await h.asA.mutation(api.bodyScans.commit, {
      scan: { ...scan, weight_kg: 76 },
    });
    expect(second).toMatchObject({
      status: "duplicate",
      existing: { weightKg: 75 },
    });
  });

  it("replaces the duplicate in place or saves a second scan", async () => {
    const h = await setup();
    const scan = scanInputOf("2026-11-01T08:30");
    const first = await h.asA.mutation(api.bodyScans.commit, { scan });
    if (first.status !== "saved") throw new Error("expected a saved scan");
    const replaced = await h.asA.mutation(api.bodyScans.resolveDuplicate, {
      scan: { ...scan, weight_kg: 76 },
      mode: "replace",
      scanId: first.scanId,
    });
    expect(replaced).toBe(first.scanId);
    await h.asA.mutation(api.bodyScans.resolveDuplicate, {
      scan: { ...scan, weight_kg: 77 },
      mode: "new",
    });
    const recent = await h.asA.query(api.bodyScans.recent, { limit: 5 });
    expect(recent.map((row) => row.weightKg).sort()).toEqual([76, 77]);
    expect(
      recent.every((row) => row.takenAt === scanDateMs("2026-11-01T08:30")),
    ).toBe(true);
  });

  it("rejects a scan with out-of-range values", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.bodyScans.commit, {
        scan: { ...scanInputOf("2026-11-01T08:30"), weight_kg: 20_000 },
      }),
    ).rejects.toThrow();
  });

  it("imports only scans for days without one", async () => {
    const h = await setup();
    await insertScanAt(h, h.userAId, noonOfDayMs("2026-10-01"), 80);
    const base = {
      weight_kg: 79,
      skeletal_muscle_kg: null,
      body_fat_kg: null,
      body_fat_pct: null,
      bmi: null,
      visceral_fat_level: null,
      bmr_kcal: null,
      inbody_score: null,
      waist_circumference_cm: null,
      height_cm: null,
    };
    const inserted = await h.asA.mutation(internal.bodyScans.insertImported, {
      scans: [
        { ...base, taken_at: "2026-10-01" },
        { ...base, taken_at: "2026-10-15" },
      ],
    });
    expect(inserted).toBe(1);
    expect(await h.asA.query(api.bodyScans.recent, { limit: 5 })).toHaveLength(
      2,
    );
  });
});
