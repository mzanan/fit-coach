import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "rules:save": async ({ asA, asB }) => {
    await asA.mutation(api.rules.save, { key: "location", value: "Hanoi" });
    await asB.mutation(api.rules.save, { key: "location", value: "Hue" });
    expect(
      await asA.query(api.rules.getActive, { key: "location" }),
    ).toMatchObject({ value: "Hanoi" });
  },
  "rules:listActive": async ({ asA, asB }) => {
    await asA.mutation(api.rules.save, { key: "location", value: "Hanoi" });
    expect(await asB.query(api.rules.listActive, {})).toEqual([]);
  },
  "rules:getActive": async ({ asA, asB }) => {
    await asA.mutation(api.rules.save, { key: "location", value: "Hanoi" });
    expect(
      await asB.query(api.rules.getActive, { key: "location" }),
    ).toBeNull();
  },
};
