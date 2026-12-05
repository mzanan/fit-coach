import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const userA = {
  subject: "user_a",
  issuer: "https://clerk.test",
  email: "a@example.com",
  name: "A",
};
const userB = {
  subject: "user_b",
  issuer: "https://clerk.test",
  email: "b@example.com",
  name: "B",
};

async function setup() {
  const t = convexTest(schema, modules);
  const asA = t.withIdentity(userA);
  const asB = t.withIdentity(userB);
  await asA.mutation(api.users.ensureMe, { analyticsConsent: false });
  await asB.mutation(api.users.ensureMe, { analyticsConsent: false });
  const probeId = await asA.mutation(api.probe.add, { label: "a-secret" });
  return { t, asA, asB, probeId };
}

describe("user wrappers isolate rows per user", () => {
  it("ensureMe upserts one users row per identity from the token claims", async () => {
    const { t, asA } = await setup();
    await asA.mutation(api.users.ensureMe, { analyticsConsent: false });
    const users = await t.run((ctx) => ctx.db.query("users").collect());
    expect(users).toHaveLength(2);
    expect(await asA.query(api.users.me, {})).toMatchObject({
      clerkId: "user_a",
      email: "a@example.com",
      name: "A",
    });
  });

  it("user A sees its own probe rows", async () => {
    const { asA, probeId } = await setup();
    expect(await asA.query(api.probe.listMine, {})).toHaveLength(1);
    expect(await asA.query(api.probe.get, { probeId })).toMatchObject({
      label: "a-secret",
    });
    expect(await asA.query(internal.probe.listMineInternal, {})).toHaveLength(
      1,
    );
  });

  it("user B cannot read user A's rows through any wrapper query", async () => {
    const { asB, probeId } = await setup();
    expect(await asB.query(api.probe.listMine, {})).toEqual([]);
    expect(await asB.query(api.probe.get, { probeId })).toBeNull();
    expect(await asB.query(internal.probe.listMineInternal, {})).toEqual([]);
    expect(await asB.query(api.users.me, {})).toMatchObject({
      clerkId: "user_b",
    });
  });

  it("user B cannot delete user A's rows", async () => {
    const { asA, asB, probeId } = await setup();
    await expect(asB.mutation(api.probe.remove, { probeId })).rejects.toThrow(
      /Not found/,
    );
    expect(await asA.query(api.probe.listMine, {})).toHaveLength(1);
  });

  it("rejects unauthenticated calls on every wrapper", async () => {
    const { t, probeId } = await setup();
    await expect(t.query(api.users.me, {})).rejects.toThrow(/Sign in required/);
    await expect(t.mutation(api.users.ensureMe, { analyticsConsent: false })).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.query(api.probe.listMine, {})).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.query(api.probe.get, { probeId })).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.mutation(api.probe.add, { label: "x" })).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.query(internal.probe.listMineInternal, {})).rejects.toThrow(
      /Sign in required/,
    );
  });

  it("rejects a signed-in identity that has no users row yet on queries", async () => {
    const { t } = await setup();
    const stranger = t.withIdentity({
      subject: "user_c",
      issuer: "https://clerk.test",
    });
    await expect(stranger.query(api.probe.listMine, {})).rejects.toThrow(
      /Account not set up yet/,
    );
  });
});
