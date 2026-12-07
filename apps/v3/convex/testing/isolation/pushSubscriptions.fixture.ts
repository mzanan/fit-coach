import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/a",
  p256dh: "k",
  auth: "a",
};

export const isolationCases: IsolationCases = {
  "pushSubscriptions:save": async ({ asA, asB }) => {
    await asA.mutation(api.pushSubscriptions.save, subscription);
    await asB.mutation(api.pushSubscriptions.save, {
      ...subscription,
      p256dh: "kb",
    });
    expect(await asA.query(api.pushSubscriptions.listMine, {})).toEqual([
      subscription,
    ]);
  },
  "pushSubscriptions:remove": async ({ asA, asB }) => {
    await asA.mutation(api.pushSubscriptions.save, subscription);
    await asB.mutation(api.pushSubscriptions.remove, {
      endpoint: subscription.endpoint,
    });
    expect(await asA.query(api.pushSubscriptions.listMine, {})).toHaveLength(1);
  },
  "pushSubscriptions:listMine": async ({ asA, asB }) => {
    await asA.mutation(api.pushSubscriptions.save, subscription);
    expect(await asB.query(api.pushSubscriptions.listMine, {})).toEqual([]);
  },
};
