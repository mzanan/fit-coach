"use client";

import { Trash2 } from "lucide-react";
import { ResponsiveDialog } from "@/components/ui/ResponsiveDialog";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MacroChips } from "@/components/ui/MacroChips";
import { Pill } from "@/components/ui/Pill";
import { MealForm } from "@/components/today/MealForm";
import { useMealRow } from "@/components/today/useMealRow";
import { macrosOf } from "@/lib/mealFields";
import type { Doc } from "@convex/_generated/dataModel";

export function MealRow({ meal }: { meal: Doc<"meals"> }) {
  const { editing, setEditing, confirming, setConfirming, pending, remove, save } =
    useMealRow(meal._id);

  return (
    <div className="flex items-center gap-1 border-b border-border py-1 last:border-b-0">
      <button
        type="button"
        aria-label={`Edit ${meal.name}`}
        onClick={() => setEditing(true)}
        className="min-h-14 min-w-0 flex-1 rounded-control py-2.5 text-left transition-colors active:bg-overlay"
      >
        <div className="flex items-center gap-2">
          <span className="truncate text-body font-medium">{meal.name}</span>
          {meal.fatQuality === "clean" ? (
            <Pill tone="muted">Clean</Pill>
          ) : meal.fatQuality === "oily" ? (
            <Pill tone="brand">Oily</Pill>
          ) : null}
        </div>
        {meal.place ? (
          <p className="mt-0.5 text-meta text-faint">{meal.place}</p>
        ) : null}
        <MacroChips macros={macrosOf(meal)} className="mt-1.5" />
      </button>
      <Button
        variant="danger"
        size="icon"
        aria-label={`Delete ${meal.name}`}
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        <Trash2 className="size-[18px]" strokeWidth={1.5} />
      </Button>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this meal?"
        body="It will be removed from today's totals."
        confirmLabel="Delete"
        tone="destructive"
        pending={pending}
        onConfirm={remove}
      />

      <ResponsiveDialog open={editing} onOpenChange={setEditing} title="Edit meal">
        <MealForm
          submitLabel="Save changes"
          pending={pending}
          showPlace={false}
          initial={{
            name: meal.name,
            category: meal.category,
            fat_quality: meal.fatQuality ?? "",
            protein_g: meal.proteinG,
            fat_g: meal.fatG,
            carbs_g: meal.carbsG,
          }}
          onSubmit={save}
        />
      </ResponsiveDialog>
    </div>
  );
}
