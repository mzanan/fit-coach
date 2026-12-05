import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const identity = {
  subject: "user_a",
  issuer: "https://clerk.test",
  email: "a@example.com",
  name: "A",
};

const fetchMock = vi.fn(async () => new Response(null));

function sentBodies() {
  return fetchMock.mock.calls.map((call) => {
    const init = (call as unknown[])[1] as RequestInit;
    return JSON.parse(String(init.body));
  });
}

async function signIn(analyticsConsent: boolean, times = 1) {
  const t = convexTest(schema, modules);
  const asA = t.withIdentity(identity);
  for (let i = 0; i < times; i++) {
    await asA.mutation(api.users.ensureMe, { analyticsConsent });
  }
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

describe("signed_up fires once, on the first users row", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends one identified event with consent, none on later sign-ins", async () => {
    await signIn(true, 2);
    const bodies = sentBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({
      api_key: "phc_test",
      event: "signed_up",
      distinct_id: "user_a",
    });
    expect(bodies[0].properties.$process_person_profile).toBeUndefined();
  });

  it("sends an anonymous event without consent", async () => {
    await signIn(false);
    const bodies = sentBodies();
    expect(bodies).toHaveLength(1);
    expect(bodies[0].distinct_id).not.toBe("user_a");
    expect(bodies[0].properties.$process_person_profile).toBe(false);
  });

  it("sends nothing when the deployment has no PostHog token", async () => {
    vi.unstubAllEnvs();
    await signIn(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
