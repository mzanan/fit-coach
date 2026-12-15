import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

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

export const isolationCases: IsolationCases = {
  "profile:view": async ({ asA, asB, userBId }) => {
    await asA.mutation(api.profile.updateTargets, { targets });
    const theirs = await asB.query(api.profile.view, {});
    expect(theirs.profile?.userId).toBe(userBId);
    expect(theirs.targets).toBeNull();
    expect((await asA.query(api.profile.view, {})).targets).toEqual(targets);
  },
  "profile:get": async ({ asA, asB, userBId }) => {
    await asA.mutation(api.profile.updateCoachRules, { rules: "a-secret" });
    const theirs = await asB.query(api.profile.get, {});
    expect(theirs?.userId).toBe(userBId);
    expect(theirs?.coachRules).toBeUndefined();
  },
  "profile:updateTargets": async ({ asA, asB }) => {
    await asB.mutation(api.profile.updateTargets, { targets });
    expect(
      (await asA.query(api.profile.get, {}))?.proteinTarget,
    ).toBeUndefined();
  },
  "profile:updateCoachRules": async ({ asA, asB }) => {
    await asB.mutation(api.profile.updateCoachRules, { rules: "b" });
    expect((await asA.query(api.profile.get, {}))?.coachRules).toBeUndefined();
  },
  "profile:updateSummaryRules": async ({ asA, asB }) => {
    await asB.mutation(api.profile.updateSummaryRules, { rules: "b" });
    expect(
      (await asA.query(api.profile.get, {}))?.summaryRules,
    ).toBeUndefined();
  },
  "profile:updateChatLanguage": async ({ asA, asB }) => {
    await asB.mutation(api.profile.updateChatLanguage, { language: "French" });
    expect(
      (await asA.query(api.profile.get, {}))?.chatLanguage,
    ).toBeUndefined();
  },
  "profile:detectChatLanguage": async ({ asA, asB }) => {
    await asB.mutation(api.profile.detectChatLanguage, { language: "French" });
    expect(
      (await asA.query(api.profile.get, {}))?.chatLanguage,
    ).toBeUndefined();
  },
  "profile:updateDiningMode": async ({ asA, asB }) => {
    await asB.mutation(api.profile.updateDiningMode, { mode: "cooks" });
    expect((await asA.query(api.profile.get, {}))?.diningMode).toBeUndefined();
  },
  "profile:updateSettings": async ({ asA, asB }) => {
    await asB.mutation(api.profile.updateSettings, {
      sex: "female",
      birthYear: 1990,
      heightCm: 160,
      timezone: "Europe/Madrid",
      dayCutoffHour: 2,
    });
    const own = await asA.query(api.profile.get, {});
    expect(own?.timezone).not.toBe("Europe/Madrid");
    expect(own?.sex).not.toBe("female");
  },
  "profile:setCurrentLocation": async ({ asA, asB }) => {
    await asB.mutation(api.profile.setCurrentLocation, { location: "Hanoi" });
    expect(
      (await asA.query(api.profile.get, {}))?.currentLocation,
    ).toBeUndefined();
  },
};
