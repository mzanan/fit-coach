import { describe, expect, it } from "vitest";
import { coachInstructions } from "@/lib/ai/coachInstructions";
import { profileFacts, type CoachProfileText } from "@/lib/ai/coachPrompt";

const EMPTY_PROFILE: CoachProfileText = {
  timezone: null,
  sex: null,
  birth_year: null,
  height_cm: null,
  dining_mode: null,
  coach_rules: null,
  summary_rules: null,
};

function instructionsFor(profile: CoachProfileText): string {
  return coachInstructions({
    today: "2026-12-15",
    profile,
    currentLocation: null,
    allowWrite: true,
    replyLanguage: null,
    rules: [],
    memoryFiles: [],
    openHealth: [],
    openItems: [],
    reminderLines: [],
  });
}

describe("coach prompt for a new user", () => {
  it("states no goal, eating pattern or habit about the user", () => {
    const text = instructionsFor(EMPTY_PROFILE);
    for (const assumed of [
      /recomposition/i,
      /eats out/i,
      /3 meals/i,
      /1\/3 of the daily/i,
      /snack \(16-18h\)/i,
      /Asia\/Ho_Chi_Minh/,
    ]) {
      expect(text).not.toMatch(assumed);
    }
    expect(text).toMatch(/Never assume their goal/);
  });

  it("names the profile facts that are missing", () => {
    expect(profileFacts(EMPTY_PROFILE, "2026-12-15")).toContain(
      "Not set: sex, age, height, timezone",
    );
  });

  it("passes the profile facts that are set", () => {
    const facts = profileFacts(
      {
        ...EMPTY_PROFILE,
        timezone: "America/Lima",
        sex: "female",
        birth_year: 1990,
        height_cm: 168,
      },
      "2026-12-15",
    );
    expect(facts).toBe(
      "\n\nThe user's profile settings say: sex female, born in 1990 (about 36 years old), height 168 cm.",
    );
  });

  it("keeps a set timezone out of the facts line", () => {
    expect(
      profileFacts(
        { ...EMPTY_PROFILE, timezone: "America/Lima" },
        "2026-12-15",
      ),
    ).toBe(
      "\n\nThe user has not filled in their profile settings. Not set: sex, age, height. Ask for them only when an answer needs them (targets, energy needs), and save what they tell you in memory.",
    );
  });
});
