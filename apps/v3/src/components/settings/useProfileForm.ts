"use client";

import type { Doc } from "@convex/_generated/dataModel";
import { useState } from "react";

import { useProfileMutations } from "@/components/settings/useProfileMutations";
import { useAction } from "@/hooks/useAction";
import { profileSettingsArgs } from "@/lib/profileInputs";

export function useProfileForm(profile: Doc<"profiles">) {
  const { pending, run } = useAction();
  const { updateSettings } = useProfileMutations();
  const [sex, setSex] = useState(profile.sex ?? "");
  const [birthYear, setBirthYear] = useState(
    profile.birthYear ? String(profile.birthYear) : "",
  );
  const [height, setHeight] = useState(
    profile.heightCm ? String(profile.heightCm) : "",
  );
  const [timezone, setTimezone] = useState(profile.timezone ?? "");
  const [cutoff, setCutoff] = useState(String(profile.dayCutoffHour));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    run(
      () =>
        updateSettings(
          profileSettingsArgs({ sex, birthYear, height, timezone, cutoff }),
        ),
      { success: "Profile saved" },
    );
  }

  return {
    pending,
    submit,
    sex,
    setSex,
    birthYear,
    setBirthYear,
    height,
    setHeight,
    timezone,
    setTimezone,
    cutoff,
    setCutoff,
  };
}
