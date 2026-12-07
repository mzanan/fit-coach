import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { setup } from "./testing/harness.fixture";

const endpoint = "https://fcm.googleapis.com/fcm/send/abc";

describe("pushSubscriptions", () => {
  it("upserts one subscription per endpoint and removes it", async () => {
    const { asA } = await setup();
    await asA.mutation(api.pushSubscriptions.save, {
      endpoint,
      p256dh: "k1",
      auth: "a1",
    });
    await asA.mutation(api.pushSubscriptions.save, {
      endpoint,
      p256dh: "k2",
      auth: "a2",
    });
    expect(await asA.query(api.pushSubscriptions.listMine, {})).toEqual([
      { endpoint, p256dh: "k2", auth: "a2" },
    ]);
    await asA.mutation(api.pushSubscriptions.remove, { endpoint });
    expect(await asA.query(api.pushSubscriptions.listMine, {})).toEqual([]);
  });

  it("rejects endpoints that are not push services", async () => {
    const { asA } = await setup();
    await expect(
      asA.mutation(api.pushSubscriptions.save, {
        endpoint: "https://evil.example.com/x",
        p256dh: "k",
        auth: "a",
      }),
    ).rejects.toThrow("Not a push service endpoint");
  });
});
