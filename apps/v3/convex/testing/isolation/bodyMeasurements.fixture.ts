import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "bodyMeasurements:log": async ({ asA, asB }) => {
    await asA.mutation(api.bodyMeasurements.log, { type: "waist", value: 82 });
    expect(
      await asB.query(api.bodyMeasurements.list, { type: "waist", limit: 5 }),
    ).toEqual([]);
  },
  "bodyMeasurements:logMeasurements": async ({ asA, asB }) => {
    await asA.mutation(api.bodyMeasurements.logMeasurements, {
      waist: 82,
      weight: 75,
    });
    expect(
      await asB.query(api.bodyMeasurements.latest, { type: "weight" }),
    ).toBeNull();
  },
  "bodyMeasurements:latest": async ({ asA, asB }) => {
    await asA.mutation(api.bodyMeasurements.log, { type: "weight", value: 75 });
    expect(
      await asB.query(api.bodyMeasurements.latest, { type: "weight" }),
    ).toBeNull();
  },
  "bodyMeasurements:list": async ({ asA, asB }) => {
    await asA.mutation(api.bodyMeasurements.log, { type: "waist", value: 82 });
    expect(
      await asA.query(api.bodyMeasurements.list, { type: "waist", limit: 5 }),
    ).toHaveLength(1);
    expect(
      await asB.query(api.bodyMeasurements.list, { type: "waist", limit: 5 }),
    ).toEqual([]);
  },
};
