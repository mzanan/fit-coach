import { Pill } from "@/components/ui/Pill";
import { Surface } from "@/components/ui/Surface";
import type { Doc } from "@convex/_generated/dataModel";
import { scanVerdict, signed } from "@/lib/scanVerdict";
import type { ScanDelta } from "@/types/body";

export function RecompHero({
  latest,
  delta,
}: {
  latest: Doc<"bodyScans">;
  delta: ScanDelta | null;
}) {
  if (!delta) {
    return (
      <Surface level="hero">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Body fat</p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className="num text-hero font-semibold tracking-(--tracking-hero)">
                {latest.bodyFatPct ?? "--"}
              </span>
              <span className="text-meta text-faint">%</span>
            </p>
          </div>
          {latest.inbodyScore != null ? (
            <Pill tone="brand">
              <span className="num">{latest.inbodyScore}</span> score
            </Pill>
          ) : null}
        </div>
        <p className="mt-3 text-meta text-muted-foreground">
          Skeletal muscle{" "}
          <span className="num">{latest.skeletalMuscleKg ?? "--"}</span> kg
          <span className="mx-1.5 text-faint">·</span>
          Weight <span className="num">{latest.weightKg ?? "--"}</span> kg
        </p>
        <p className="mt-4 text-meta text-faint">
          First scan. Import another in 4 weeks to see the trend.
        </p>
      </Surface>
    );
  }

  const lead =
    delta.skeletalMuscleKg != null
      ? {
          label: "Skeletal muscle",
          value: delta.skeletalMuscleKg,
          unit: "kg",
        }
      : delta.bodyFatPct != null
        ? { label: "Body fat", value: delta.bodyFatPct, unit: "%" }
        : delta.weightKg != null
          ? { label: "Weight", value: delta.weightKg, unit: "kg" }
          : null;

  if (!lead) {
    return (
      <Surface level="hero">
        <p className="eyebrow">Last scan</p>
        <p className="mt-3 text-body text-muted-foreground">
          This scan and the previous one share no comparable values.
        </p>
      </Surface>
    );
  }

  const note = scanVerdict(delta);

  return (
    <Surface level="hero">
      <p className="eyebrow">
        {lead.label}, {delta.days} days
      </p>
      <p className="mt-2 flex items-baseline gap-2">
        <span className="num text-hero font-semibold tracking-(--tracking-hero)">
          {signed(lead.value)}
        </span>
        <span className="text-meta text-faint">{lead.unit}</span>
      </p>
      <p className="mt-3 text-meta text-muted-foreground">
        Body fat{" "}
        <span className="num">
          {delta.bodyFatKg != null ? signed(delta.bodyFatKg) : "--"}
        </span>{" "}
        kg
        <span className="mx-1.5 text-faint">·</span>
        Weight{" "}
        <span className="num">
          {delta.weightKg != null ? signed(delta.weightKg) : "--"}
        </span>{" "}
        kg
      </p>
      {note ? <p className="mt-4 text-body">{note}</p> : null}
    </Surface>
  );
}
