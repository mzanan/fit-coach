import { expect, vi } from "vitest";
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
  "bodyScans:generateUploadUrl": async ({ asA, asB }) => {
    await savedScanOfA(asA);
    expect(
      typeof (await asB.mutation(api.bodyScans.generateUploadUrl, {})),
    ).toBe("string");
    expect(await asB.query(api.bodyScans.recent, { limit: 5 })).toEqual([]);
  },
  "bodyScans:visionAvailable": async ({ asA, asB }) => {
    await savedScanOfA(asA);
    expect(await asB.query(api.bodyScans.visionAvailable, {})).toBe(
      await asA.query(api.bodyScans.visionAvailable, {}),
    );
  },
  "inbody:importScan": async ({ t, asA, asB }) => {
    await savedScanOfA(asA);
    vi.stubEnv("AI_VISION_API_KEY", "key");
    vi.stubEnv("AI_VISION_BASE_URL", "https://vision.test/v1");
    vi.stubEnv("AI_VISION_MODEL", "vision-model");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      test_datetime: "2026-03-02 08:30",
                      height_cm: 175,
                      weight_kg: 70,
                      body_fat_pct: 20,
                      body_fat_kg: 14,
                      fat_free_mass_kg: 56,
                      bmi: 70 / (1.75 * 1.75),
                    }),
                  },
                },
              ],
            }),
          ),
      ),
    );
    try {
      const storageId = await t.run((ctx) =>
        ctx.storage.store(new Blob(["jpeg"], { type: "image/jpeg" })),
      );
      const result = await asB.action(api.inbody.importScan, {
        storageId,
        fileName: "scan.jpg",
        contentType: "image/jpeg",
      });
      expect(result.status).toBe("saved");
      const [mine] = await asA.query(api.bodyScans.recent, { limit: 5 });
      expect(mine.weightKg).toBe(75);
      expect(await asA.query(api.bodyScans.recent, { limit: 5 })).toHaveLength(
        1,
      );
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  },
};
