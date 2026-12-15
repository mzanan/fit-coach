"use client";

import type { Doc } from "@convex/_generated/dataModel";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Field, Input, Label } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Surface } from "@/components/ui/Surface";
import { useProfileMutations } from "@/components/settings/useProfileMutations";
import { useAction } from "@/hooks/useAction";

export function ProfileForm({ profile }: { profile: Doc<"profiles"> }) {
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
        updateSettings({
          sex: sex === "female" || sex === "male" ? sex : null,
          birthYear: birthYear === "" ? null : Number(birthYear),
          heightCm: height === "" ? null : Number(height),
          timezone: timezone.trim() || null,
          dayCutoffHour: Number(cutoff),
        }),
      { success: "Profile saved" },
    );
  }

  return (
    <Surface>
      <form onSubmit={submit} className="space-y-card">
        <div>
          <Label>Sex</Label>
          <Segmented
            options={[
              { value: "male", label: "Male" },
              { value: "female", label: "Female" },
            ]}
            value={sex}
            onChange={setSex}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            id="birth_year"
            label="Birth year"
            value={birthYear}
            onChange={setBirthYear}
            min={1900}
            placeholder="Year"
          />
          <NumberField
            id="height_cm"
            label="Height (cm)"
            value={height}
            onChange={setHeight}
            placeholder="cm"
          />
        </div>
        <Field
          id="timezone"
          label="Timezone"
          hint="IANA name, for example America/New_York."
        >
          <Input
            id="timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            placeholder="Region/City"
            aria-describedby="timezone-hint"
          />
        </Field>
        <NumberField
          id="day_cutoff_hour"
          label="Day cutoff hour"
          value={cutoff}
          onChange={setCutoff}
          min={0}
          step={1}
          hint="Hours after midnight before a new day starts. At 4, a 3am meal still counts as yesterday."
        />
        <Button type="submit" size="lg" className="w-full" pending={pending}>
          Save profile
        </Button>
      </form>
    </Surface>
  );
}
