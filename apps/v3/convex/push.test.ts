import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setup, type Harness } from "./testing/harness.fixture";

const sendNotification = vi.hoisted(() => vi.fn());

vi.mock("web-push", () => ({ default: { sendNotification } }));

const endpoint = "https://fcm.googleapis.com/fcm/send/abc";

async function subscribe(h: Harness) {
  await h.asA.mutation(api.pushSubscriptions.save, {
    endpoint,
    p256dh: "p256dh",
    auth: "auth",
  });
}

async function send(h: Harness) {
  return await h.t.action(internal.push.sendToUser, {
    userId: h.userAId,
    title: "Coach",
    body: "Logged your lunch.",
  });
}

describe("push to a user", () => {
  beforeEach(() => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "public");
    vi.stubEnv("VAPID_PRIVATE_KEY", "private");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
    sendNotification.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends the payload to each saved subscription", async () => {
    sendNotification.mockResolvedValue({});
    const h = await setup();
    await subscribe(h);
    expect(await send(h)).toEqual({ sent: 1 });
    const [subscription, payload] = sendNotification.mock.calls[0];
    expect(subscription).toEqual({
      endpoint,
      keys: { p256dh: "p256dh", auth: "auth" },
    });
    expect(JSON.parse(payload)).toEqual({
      title: "Coach",
      body: "Logged your lunch.",
    });
  });

  it("drops a subscription the push service reports as gone", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("gone"), { statusCode: 410 }),
    );
    const h = await setup();
    await subscribe(h);
    expect(await send(h)).toEqual({ sent: 0 });
    expect(await h.asA.query(api.pushSubscriptions.listMine, {})).toEqual([]);
  });

  it("sends nothing when the deployment has no VAPID keys", async () => {
    vi.unstubAllEnvs();
    const h = await setup();
    await subscribe(h);
    expect(await send(h)).toEqual({ sent: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
