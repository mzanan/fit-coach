import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";

async function startForA({ asA }: Harness) {
  await asA.mutation(api.importFiles.start, {
    name: "a.md",
    chunkTotal: 2,
    textHash: "h",
  });
}

async function finishForA({ asA }: Harness) {
  await asA.mutation(api.importFiles.finish, {
    name: "a.md",
    error: null,
    result: "a-secret",
  });
}

async function aFile({ asA }: Harness) {
  const [file] = await asA.query(api.importFiles.list, {});
  return file;
}

export const isolationCases: IsolationCases = {
  "importFiles:start": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.start, {
      name: "a.md",
      chunkTotal: 9,
      textHash: "x",
    });
    expect((await aFile(h)).chunkTotal).toBe(2);
  },
  "importFiles:cached": async (h) => {
    await startForA(h);
    await finishForA(h);
    expect(
      await h.asB.query(api.importFiles.cached, {
        name: "a.md",
        textHash: "h",
      }),
    ).toBeNull();
  },
  "importFiles:progress": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.progress, {
      name: "a.md",
      chunkIndex: 1,
    });
    expect((await aFile(h)).chunkIndex).toBe(0);
  },
  "importFiles:touch": async (h) => {
    await startForA(h);
    const before = (await aFile(h)).updatedAt;
    await h.asB.mutation(api.importFiles.touch, { name: "a.md" });
    expect((await aFile(h)).updatedAt).toBe(before);
  },
  "importFiles:latestActivity": async (h) => {
    await startForA(h);
    expect(await h.asB.query(api.importFiles.latestActivity, {})).toBeNull();
  },
  "importFiles:noteRetry": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.noteRetry, {
      name: "a.md",
      note: "x",
    });
    expect((await aFile(h)).error).toBeNull();
  },
  "importFiles:finish": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.finish, {
      name: "a.md",
      error: "x",
      result: null,
    });
    expect((await aFile(h)).status).toBe("processing");
  },
  "importFiles:failProcessing": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.failProcessing, { reason: "x" });
    expect((await aFile(h)).status).toBe("processing");
  },
  "importFiles:failStale": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.failStale, { reason: "x" });
    expect((await aFile(h)).status).toBe("processing");
  },
  "importFiles:clear": async (h) => {
    await startForA(h);
    await h.asB.mutation(api.importFiles.clear, {});
    expect(await h.asA.query(api.importFiles.list, {})).toHaveLength(1);
  },
  "importFiles:savedResults": async (h) => {
    await startForA(h);
    await finishForA(h);
    expect(await h.asB.query(api.importFiles.savedResults, {})).toEqual([]);
  },
  "importFiles:list": async (h) => {
    await startForA(h);
    expect(await h.asB.query(api.importFiles.list, {})).toEqual([]);
  },
};
