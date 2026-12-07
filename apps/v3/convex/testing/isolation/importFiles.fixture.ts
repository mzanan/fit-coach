import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";
import { ownedFixtures } from "../tables.fixture";

async function fileForA({ t, userAId }: Harness) {
  await t.run((ctx) =>
    ctx.db.insert(
      "importFiles",
      ownedFixtures.importFiles({ userId: userAId }),
    ),
  );
}

export const isolationCases: IsolationCases = {
  "importFiles:latestActivity": async (h) => {
    await fileForA(h);
    expect(await h.asB.query(api.importFiles.latestActivity, {})).toBeNull();
  },
  "importFiles:list": async (h) => {
    await fileForA(h);
    expect(await h.asB.query(api.importFiles.list, {})).toEqual([]);
    expect(await h.asA.query(api.importFiles.list, {})).toHaveLength(1);
  },
};
