import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const probePath = "testing/probe.fixture";
const probe = {
  add: makeFunctionReference<"mutation", { label: string }, Id<"probe">>(
    `${probePath}:add`,
  ),
  remove: makeFunctionReference<"mutation", { probeId: Id<"probe"> }, null>(
    `${probePath}:remove`,
  ),
  listMine: makeFunctionReference<
    "query",
    Record<string, never>,
    Doc<"probe">[]
  >(`${probePath}:listMine`),
  get: makeFunctionReference<
    "query",
    { probeId: Id<"probe"> },
    Doc<"probe"> | null
  >(`${probePath}:get`),
  listMineInternal: makeFunctionReference<
    "query",
    Record<string, never>,
    Doc<"probe">[]
  >(`${probePath}:listMineInternal`),
};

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
  const t = convexTest(schema, {
    ...modules,
    "./testing/probe.fixture.ts": () => import("./testing/probe.fixture"),
  });
  const asA = t.withIdentity(userA);
  const asB = t.withIdentity(userB);
  await asA.mutation(api.users.ensureMe, { analyticsConsent: false });
  await asB.mutation(api.users.ensureMe, { analyticsConsent: false });
  const probeId = await asA.mutation(probe.add, { label: "a-secret" });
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
    expect(await asA.query(probe.listMine, {})).toHaveLength(1);
    expect(await asA.query(probe.get, { probeId })).toMatchObject({
      label: "a-secret",
    });
    expect(await asA.query(probe.listMineInternal, {})).toHaveLength(1);
  });

  it("user B cannot read user A's rows through any wrapper query", async () => {
    const { asB, probeId } = await setup();
    expect(await asB.query(probe.listMine, {})).toEqual([]);
    expect(await asB.query(probe.get, { probeId })).toBeNull();
    expect(await asB.query(probe.listMineInternal, {})).toEqual([]);
    expect(await asB.query(api.users.me, {})).toMatchObject({
      clerkId: "user_b",
    });
  });

  it("user B cannot delete user A's rows", async () => {
    const { asA, asB, probeId } = await setup();
    await expect(asB.mutation(probe.remove, { probeId })).rejects.toThrow(
      /Not found/,
    );
    expect(await asA.query(probe.listMine, {})).toHaveLength(1);
  });

  it("rejects unauthenticated calls on every wrapper", async () => {
    const { t, probeId } = await setup();
    await expect(t.query(api.users.me, {})).rejects.toThrow(/Sign in required/);
    await expect(
      t.mutation(api.users.ensureMe, { analyticsConsent: false }),
    ).rejects.toThrow(/Sign in required/);
    await expect(t.query(probe.listMine, {})).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.query(probe.get, { probeId })).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.mutation(probe.add, { label: "x" })).rejects.toThrow(
      /Sign in required/,
    );
    await expect(t.query(probe.listMineInternal, {})).rejects.toThrow(
      /Sign in required/,
    );
  });

  it("rejects a signed-in identity that has no users row yet on queries", async () => {
    const { t } = await setup();
    const stranger = t.withIdentity({
      subject: "user_c",
      issuer: "https://clerk.test",
    });
    await expect(stranger.query(probe.listMine, {})).rejects.toThrow(
      /Account not set up yet/,
    );
  });
});
