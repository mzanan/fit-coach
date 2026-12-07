import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

export const isolationCases: IsolationCases = {
  "users:ensureMe": async ({ asB, userBId }) => {
    const me = await asB.mutation(api.users.ensureMe, {
      analyticsConsent: false,
    });
    expect(me._id).toBe(userBId);
  },
  "users:me": async ({ asB, userBId }) => {
    expect((await asB.query(api.users.me, {}))._id).toBe(userBId);
  },
  "probe:add": async ({ asA, asB }) => {
    await asA.mutation(api.probe.add, { label: "a-secret" });
    expect(await asB.query(api.probe.listMine, {})).toEqual([]);
  },
  "probe:listMine": async ({ asA, asB }) => {
    await asA.mutation(api.probe.add, { label: "a-secret" });
    expect(await asA.query(api.probe.listMine, {})).toHaveLength(1);
    expect(await asB.query(api.probe.listMine, {})).toEqual([]);
  },
  "probe:get": async ({ asA, asB }) => {
    const probeId = await asA.mutation(api.probe.add, { label: "a-secret" });
    expect(await asB.query(api.probe.get, { probeId })).toBeNull();
  },
  "probe:remove": async ({ asA, asB }) => {
    const probeId = await asA.mutation(api.probe.add, { label: "a-secret" });
    await expect(asB.mutation(api.probe.remove, { probeId })).rejects.toThrow();
    expect(await asA.query(api.probe.get, { probeId })).not.toBeNull();
  },
};
