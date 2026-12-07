import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { setup, type Harness } from "./testing/harness.fixture";

const sheet = {
  test_datetime: "2026-03-02 08:30",
  height_cm: 175,
  weight_kg: 70,
  body_fat_pct: 20,
  body_fat_kg: 14,
  fat_free_mass_kg: 56,
  bmi: 70 / (1.75 * 1.75),
};

function replyWith(content: unknown) {
  return vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(content) } }],
        }),
      ),
  );
}

async function upload(h: Harness) {
  return await h.t.run((ctx) =>
    ctx.storage.store(new Blob(["jpeg-bytes"], { type: "image/jpeg" })),
  );
}

async function importAs(h: Harness) {
  return await h.asA.action(api.inbody.importScan, {
    storageId: await upload(h),
    fileName: "scan.jpg",
    contentType: "image/jpeg",
  });
}

describe("InBody photo import", () => {
  beforeEach(() => {
    vi.stubEnv("AI_VISION_API_KEY", "key");
    vi.stubEnv("AI_VISION_BASE_URL", "https://vision.test/v1");
    vi.stubEnv("AI_VISION_MODEL", "vision-model");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("saves a consistent sheet, then reports the same day as a duplicate", async () => {
    vi.stubGlobal("fetch", replyWith(sheet));
    const h = await setup();
    const first = await importAs(h);
    expect(first).toMatchObject({
      status: "saved",
      saved: { takenAt: "2026-03-02T08:30", weightKg: 70 },
    });
    const second = await importAs(h);
    expect(second).toMatchObject({
      status: "duplicate",
      existing: { weightKg: 70 },
    });
    const files = await h.t.run((ctx) =>
      ctx.db.system.query("_storage").collect(),
    );
    expect(files).toHaveLength(0);
  });

  it("asks for review when the date cannot be read", async () => {
    vi.stubGlobal("fetch", replyWith({ ...sheet, test_datetime: null }));
    const h = await setup();
    expect(await importAs(h)).toMatchObject({
      status: "review",
      preview: null,
    });
  });

  it("explains a provider rejection in plain words", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 401 })),
    );
    const h = await setup();
    await expect(importAs(h)).rejects.toThrow("rejected the vision key");
  });

  it("refuses when the deployment has no vision key", async () => {
    vi.unstubAllEnvs();
    const h = await setup();
    await expect(importAs(h)).rejects.toThrow("AI key is not configured");
  });
  it("refuses another user's upload and keeps it", async () => {
    const h = await setup();
    const storageId = await upload(h);
    await h.t.run((ctx) =>
      ctx.db.insert("uploads", { userId: h.userBId, storageId }),
    );
    await expect(
      h.asA.action(api.inbody.importScan, {
        storageId,
        fileName: "scan.jpg",
        contentType: "image/jpeg",
      }),
    ).rejects.toThrow("Upload not found");
    expect(
      await h.t.run((ctx) => ctx.db.system.get("_storage", storageId)),
    ).not.toBe(null);
  });
});
