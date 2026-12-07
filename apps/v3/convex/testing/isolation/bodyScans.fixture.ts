import { expect } from "vitest";
import { api } from "../../_generated/api";
import { scanInputOf, todayOfDefaults } from "../body.fixture";
import type { IsolationCases } from "../isolation.fixture";

const scan = scanInputOf("2026-11-01T08:30");

async function savedScanOfA(asA: Parameters<IsolationCases[string]>[0]["asA"]) {
  const saved = await asA.mutation(api.bodyScans.commit, { scan });
  if (saved.status !== "saved") throw new Error("expected a saved scan");
  return saved.scanId;
}

export const isolationCases: IsolationCases = {
  "bodyScans:overview": async ({ asA, asB }) => {
    await savedScanOfA(asA);
    const overview = await asB.query(api.bodyScans.overview, {
      today: todayOfDefaults(),
    });
    expect(overview.latest).toBeNull();
    expect(overview.history).toEqual([]);
  },
  "bodyScans:latestTakenAt": async ({ asA, asB }) => {
    await savedScanOfA(asA);
    expect(await asB.query(api.bodyScans.latestTakenAt, {})).toBeNull();
  },
  "bodyScans:recent": async ({ asA, asB }) => {
    await savedScanOfA(asA);
    expect(await asB.query(api.bodyScans.recent, { limit: 5 })).toEqual([]);
  },
  "bodyScans:commit": async ({ asA, asB }) => {
    await savedScanOfA(asA);
    const second = await asB.mutation(api.bodyScans.commit, { scan });
    expect(second.status).toBe("saved");
  },
  "bodyScans:resolveDuplicate": async ({ asA, asB }) => {
    const scanId = await savedScanOfA(asA);
    await expect(
      asB.mutation(api.bodyScans.resolveDuplicate, {
        scan: { ...scan, weight_kg: 50 },
        mode: "replace",
        scanId,
      }),
    ).rejects.toThrow();
    const [mine] = await asA.query(api.bodyScans.recent, { limit: 1 });
    expect(mine.weightKg).toBe(75);
  },
};
