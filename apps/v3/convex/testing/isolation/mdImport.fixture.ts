import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";
import { ownedFixtures } from "../tables.fixture";

const extractionJson = JSON.stringify({
  days: [],
  catalog_items: [{ name: "a-secret" }],
  rules: [],
  body_scans: [],
  warnings: [],
});

async function runForA(
  { t, userAId }: Harness,
  status: "running" | "done" = "running",
): Promise<Id<"importRuns">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const runId = await ctx.db.insert("importRuns", {
      ...ownedFixtures.importRuns({ userId: userAId }),
      createdAt: now,
      updatedAt: now,
      status,
    });
    await ctx.db.insert("importChunks", {
      ...ownedFixtures.importChunks({ userId: userAId, runId }),
      result: extractionJson,
    });
    await ctx.db.insert("importFiles", {
      ...ownedFixtures.importFiles({ userId: userAId }),
      runId,
    });
    return runId;
  });
}

async function aRun(h: Harness, runId: Id<"importRuns">) {
  return await h.t.run((ctx) => ctx.db.get("importRuns", runId));
}

export const isolationCases: IsolationCases = {
  "mdImport:generateUploadUrl": async (h) => {
    const runId = await runForA(h);
    expect(
      typeof (await h.asB.mutation(api.mdImport.generateUploadUrl, {})),
    ).toBe("string");
    expect(await aRun(h, runId)).not.toBeNull();
  },
  "mdImport:start": async (h) => {
    await runForA(h);
    await h.t.run((ctx) =>
      ctx.db.insert(
        "aiCredentials",
        ownedFixtures.aiCredentials({ userId: h.userAId }),
      ),
    );
    const storageId = await h.t.run((ctx) =>
      ctx.storage.store(new Blob(["# B log"])),
    );
    expect(
      await h.asB.mutation(api.mdImport.start, {
        files: [{ name: "b.md", storageId }],
      }),
    ).toEqual({
      error: "Add your AI provider key in Settings > AI; MD import needs AI",
    });
    expect(await h.asA.query(api.mdImport.current, {})).toMatchObject({
      status: "running",
    });
  },
  "mdImport:cancel": async (h) => {
    const runId = await runForA(h);
    expect(await h.asB.mutation(api.mdImport.cancel, { runId })).toBe(false);
    expect((await aRun(h, runId))?.cancelled).toBe(false);
  },
  "mdImport:forget": async (h) => {
    const runId = await runForA(h);
    expect(await h.asB.mutation(api.mdImport.forget, { runId })).toBe(false);
    expect(await aRun(h, runId)).toMatchObject({
      cancelled: false,
      dismissed: false,
    });
  },
  "mdImport:clear": async (h) => {
    const runId = await runForA(h);
    await h.asB.mutation(api.mdImport.clear, {});
    expect(await aRun(h, runId)).not.toBeNull();
    expect(await h.asA.query(api.importFiles.list, {})).toHaveLength(1);
  },
  "mdImport:current": async (h) => {
    await runForA(h);
    expect(await h.asB.query(api.mdImport.current, {})).toBeNull();
  },
  "mdImport:extraction": async (h) => {
    const runId = await runForA(h, "done");
    expect(await h.asB.query(api.mdImport.extraction, { runId })).toBeNull();
    expect(
      (await h.asA.query(api.mdImport.extraction, { runId }))?.catalog_items,
    ).toHaveLength(1);
  },
  "mdImport:saved": async (h) => {
    await runForA(h, "done");
    expect(await h.asB.query(api.mdImport.saved, {})).toBeNull();
    expect(
      (await h.asA.query(api.mdImport.saved, {}))?.catalog_items,
    ).toHaveLength(1);
  },
};
