import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { todayOfDefaults } from "./testing/body.fixture";
import { setup } from "./testing/harness.fixture";
import { ownedFixtures } from "./testing/tables.fixture";

const targets = {
  protein_target: 170,
  fat_min: 55,
  fat_max: 75,
  fat_floor: 45,
  carbs_gym: 250,
  carbs_rest: 180,
  calories_target: 2400,
  calories_rest: 2100,
};

describe("profile", () => {
  it("returns only the caller's profile", async () => {
    const h = await setup();
    const a = await h.asA.query(api.profile.get, {});
    expect(a?.userId).toBe(h.userAId);
    expect((await h.asB.query(api.profile.get, {}))?.userId).toBe(h.userBId);
  });

  it("saves targets without a plan history and records an edit once plans exist", async () => {
    const h = await setup();
    await h.asA.mutation(api.profile.updateTargets, { targets });
    expect((await h.asA.query(api.profile.get, {}))?.proteinTarget).toBe(170);
    expect(
      await h.asA.query(api.plans.forDay, { day: todayOfDefaults() }),
    ).toBeNull();

    await h.t.run((ctx) =>
      ctx.db.insert("plans", {
        ...ownedFixtures.plans({ userId: h.userAId }),
        effectiveFrom: "2026-01-01",
      }),
    );
    await h.asA.mutation(api.profile.updateTargets, {
      targets: { ...targets, protein_target: 180 },
    });
    const plan = await h.asA.query(api.plans.forDay, {
      day: todayOfDefaults(),
    });
    expect(plan).toMatchObject({
      effectiveFrom: todayOfDefaults(),
      phase: "cut",
      proteinTarget: 180,
      decision: "Targets edited directly.",
    });
    await h.asA.mutation(api.profile.updateTargets, {
      targets: { ...targets, protein_target: 180 },
    });
    const plans = await h.t.run((ctx) => ctx.db.query("plans").collect());
    expect(plans).toHaveLength(2);
  });

  it("rejects targets out of order and writes once per key", async () => {
    const h = await setup();
    await expect(
      h.asA.mutation(api.profile.updateTargets, {
        targets: { ...targets, fat_floor: 90 },
      }),
    ).rejects.toThrow("Fat floor, min and max must be in ascending order");
    const args = { targets, idempotencyKey: "coach:r1:t1" };
    await h.asA.mutation(api.profile.updateTargets, args);
    await h.asA.mutation(api.profile.updateTargets, {
      targets: { ...targets, protein_target: 200 },
    });
    await h.asA.mutation(api.profile.updateTargets, args);
    expect((await h.asA.query(api.profile.get, {}))?.proteinTarget).toBe(200);
  });

  it("trims rules and clears them when empty", async () => {
    const h = await setup();
    await h.asA.mutation(api.profile.updateCoachRules, {
      rules: "  short answers  ",
    });
    await h.asA.mutation(api.profile.updateSummaryRules, { rules: "bullets" });
    let profile = await h.asA.query(api.profile.get, {});
    expect(profile).toMatchObject({
      coachRules: "short answers",
      summaryRules: "bullets",
    });
    await h.asA.mutation(api.profile.updateCoachRules, { rules: "   " });
    profile = await h.asA.query(api.profile.get, {});
    expect(profile?.coachRules).toBeUndefined();
  });

  it("validates chat language, dining mode and settings", async () => {
    const h = await setup();
    await h.asA.mutation(api.profile.updateChatLanguage, {
      language: "Spanish",
    });
    await h.asA.mutation(api.profile.updateDiningMode, { mode: "cooks" });
    await h.asA.mutation(api.profile.updateSettings, {
      sex: "female",
      birthYear: 1990,
      heightCm: 170,
      timezone: "Europe/Madrid",
      dayCutoffHour: 3,
    });
    expect(await h.asA.query(api.profile.get, {})).toMatchObject({
      chatLanguage: "Spanish",
      diningMode: "cooks",
      sex: "female",
      birthYear: 1990,
      timezone: "Europe/Madrid",
      dayCutoffHour: 3,
    });
    await expect(
      h.asA.mutation(api.profile.updateDiningMode, { mode: "buffet" }),
    ).rejects.toThrow();
    await expect(
      h.asA.mutation(api.profile.updateSettings, {
        sex: "male",
        birthYear: null,
        heightCm: null,
        timezone: "Mars/Base",
        dayCutoffHour: 4,
      }),
    ).rejects.toThrow("Use a valid IANA timezone name");
    await expect(
      h.asA.mutation(api.profile.updateSettings, {
        sex: null,
        birthYear: new Date().getFullYear() + 1,
        heightCm: null,
        timezone: null,
        dayCutoffHour: 4,
      }),
    ).rejects.toThrow("Birth year cannot be in the future.");
    await h.asA.mutation(api.profile.updateSettings, {
      sex: null,
      birthYear: null,
      heightCm: 172,
      timezone: null,
      dayCutoffHour: 4,
    });
    const cleared = await h.asA.query(api.profile.get, {});
    expect(cleared).toMatchObject({ heightCm: 172 });
    expect(cleared?.sex).toBeUndefined();
    expect(cleared?.timezone).toBeUndefined();
  });

  it("stores a detected chat language only when none is set", async () => {
    const h = await setup();
    expect(
      await h.asA.mutation(api.profile.detectChatLanguage, {
        language: "not a language at all ok",
      }),
    ).toBe(false);
    expect(
      await h.asA.mutation(api.profile.detectChatLanguage, {
        language: " Spanish ",
      }),
    ).toBe(true);
    expect(
      await h.asA.mutation(api.profile.detectChatLanguage, {
        language: "English",
      }),
    ).toBe(false);
    expect((await h.asA.query(api.profile.get, {}))?.chatLanguage).toBe(
      "Spanish",
    );
  });

  it("sets and clears the current location once per key", async () => {
    const h = await setup();
    const saved = await h.asA.mutation(api.profile.setCurrentLocation, {
      location: " Da Nang ",
      idempotencyKey: "coach:r2:t1",
    });
    expect(saved).toEqual({ currentLocation: "Da Nang" });
    await h.asA.mutation(api.profile.setCurrentLocation, { location: null });
    expect(
      (await h.asA.query(api.profile.get, {}))?.currentLocation,
    ).toBeUndefined();
  });

  it("does not reach another user's profile", async () => {
    const h = await setup();
    await h.asB.mutation(api.profile.updateCoachRules, { rules: "b rules" });
    expect(
      (await h.asA.query(api.profile.get, {}))?.coachRules,
    ).toBeUndefined();
  });
});
