import { StackedBar } from "@/components/ui/StackedBar";
import { Surface } from "@/components/ui/Surface";
import type { Doc } from "@convex/_generated/dataModel";

export function CompositionCard({ scan }: { scan: Doc<"bodyScans"> }) {
  const fat = scan.bodyFatKg;
  const muscle = scan.skeletalMuscleKg;
  const lean = scan.fatFreeMassKg;

  const usable = fat != null && lean != null && muscle != null;
  const other = usable ? Math.max(0, Math.round((lean - muscle) * 10) / 10) : 0;

  return (
    <Surface>
      <div className="flex items-baseline justify-between">
        <h2 className="text-title font-medium tracking-(--tracking-snug)">
          Composition
        </h2>
        {scan.weightKg != null ? (
          <span className="text-meta text-faint">
            <span className="num">{scan.weightKg}</span> kg total
          </span>
        ) : null}
      </div>

      <div className="mt-4">
        {usable ? (
          <StackedBar
            unit="kg"
            ariaLabel={`Body composition: ${fat} kilograms of fat, ${muscle} of skeletal muscle and ${other} of other lean mass`}
            segments={[
              { label: "Fat mass", value: fat, className: "bg-macro-fat" },
              {
                label: "Skeletal muscle",
                value: muscle,
                className: "bg-macro-protein",
              },
              {
                label: "Other lean",
                value: other,
                className: "bg-macro-carbs",
              },
            ]}
          />
        ) : (
          <p className="text-meta text-muted-foreground">
            Not enough values on this scan.
          </p>
        )}
      </div>
    </Surface>
  );
}
