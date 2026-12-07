"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Surface } from "@/components/ui/Surface";
import { useProfileMutations } from "@/components/settings/useProfileMutations";
import type { Targets } from "@/lib/targets";
import { useAction } from "@/hooks/useAction";

export function TargetsForm({ targets }: { targets: Targets | null }) {
  const { pending, run } = useAction();
  const { updateTargets } = useProfileMutations();
  const hadTargets = targets !== null;
  const [v, setV] = useState({
    protein_target: targets ? String(targets.protein_target) : "",
    fat_min: targets ? String(targets.fat_min) : "",
    fat_max: targets ? String(targets.fat_max) : "",
    fat_floor: targets ? String(targets.fat_floor) : "",
    carbs_gym: targets ? String(targets.carbs_gym) : "",
    carbs_rest: targets ? String(targets.carbs_rest) : "",
    calories_target: targets ? String(targets.calories_target) : "",
    calories_rest: targets ? String(targets.calories_rest) : "",
  });
  const set = (k: keyof typeof v) => (val: string) =>
    setV((prev) => ({ ...prev, [k]: val }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    run(
      () =>
        updateTargets({
          targets: {
            protein_target: Number(v.protein_target),
            fat_min: Number(v.fat_min),
            fat_max: Number(v.fat_max),
            fat_floor: Number(v.fat_floor),
            carbs_gym: Number(v.carbs_gym),
            carbs_rest: Number(v.carbs_rest),
            calories_target: Number(v.calories_target),
            calories_rest: Number(v.calories_rest),
          },
        }),
      { success: "Targets saved" },
    );
  }

  return (
    <Surface>
      <form onSubmit={submit} className="space-y-card">
        <div>
          <p className="eyebrow mb-1.5">Calories</p>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="calories_target"
              label="Gym day"
              value={v.calories_target}
              onChange={set("calories_target")}
            />
            <NumberField
              id="calories_rest"
              label="Rest day"
              value={v.calories_rest}
              onChange={set("calories_rest")}
            />
          </div>
        </div>
        <NumberField
          id="protein_target"
          label="Protein (g)"
          value={v.protein_target}
          onChange={set("protein_target")}
        />
        <div>
          <p className="eyebrow mb-1.5">Carbs (g)</p>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              id="carbs_gym"
              label="Gym day"
              value={v.carbs_gym}
              onChange={set("carbs_gym")}
            />
            <NumberField
              id="carbs_rest"
              label="Rest day"
              value={v.carbs_rest}
              onChange={set("carbs_rest")}
            />
          </div>
        </div>
        <div>
          <p className="eyebrow mb-1.5">Fat (g)</p>
          <div className="grid grid-cols-3 gap-2">
            <NumberField
              id="fat_floor"
              label="Floor"
              value={v.fat_floor}
              onChange={set("fat_floor")}
            />
            <NumberField
              id="fat_min"
              label="Min"
              value={v.fat_min}
              onChange={set("fat_min")}
            />
            <NumberField
              id="fat_max"
              label="Max"
              value={v.fat_max}
              onChange={set("fat_max")}
            />
          </div>
          <p className="mt-2 text-meta text-muted-foreground">
            Min and max are the target band. Floor is the hard minimum.
          </p>
        </div>
        <Button type="submit" size="lg" className="w-full" pending={pending}>
          {hadTargets ? "Save targets" : "Set targets"}
        </Button>
      </form>
    </Surface>
  );
}
