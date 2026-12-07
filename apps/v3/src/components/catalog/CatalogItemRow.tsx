"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";

import { CatalogComponentsEditor } from "@/components/catalog/CatalogComponentsEditor";
import { CatalogForm } from "@/components/catalog/CatalogForm";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ResponsiveDialog } from "@/components/ui/ResponsiveDialog";
import { MacroChips } from "@/components/ui/MacroChips";
import { Pill } from "@/components/ui/Pill";
import { useCatalogMutations } from "@/components/catalog/useCatalogMutations";
import { macrosOf } from "@/lib/mealFields";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { useAction } from "@/hooks/useAction";
import { parseClosedWeekdays } from "@/lib/mealFit";

export function CatalogItemRow({
  item,
  selectMode = false,
  selected = false,
  onToggleSelect,
}: {
  item: Doc<"catalogItems">;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: Id<"catalogItems">) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { pending, run } = useAction();
  const catalog = useCatalogMutations();

  return (
    <div
      className="flex items-start gap-3 px-card py-3.5"
      onClick={selectMode ? () => onToggleSelect?.(item._id) : undefined}
      role={selectMode ? "button" : undefined}
    >
      {selectMode ? (
        <Checkbox
          checked={selected}
          onChange={() => onToggleSelect?.(item._id)}
          aria-label={`Select ${item.name}`}
          className="mt-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        />
      ) : null}
      <button
        type="button"
        aria-label={`Edit ${item.name}`}
        aria-hidden={selectMode || undefined}
        tabIndex={selectMode ? -1 : undefined}
        onClick={selectMode ? undefined : () => setEditing(true)}
        className="min-h-14 w-full min-w-0 flex-1 rounded-control text-left transition-colors duration-(--dur-fast) active:bg-overlay"
      >
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-body font-medium">
            {item.name}
          </span>
          {item.isComposable ? (
            <Pill tone="brand" className="shrink-0">
              Build your own
            </Pill>
          ) : null}
          {item.fatQuality === "oily" ? (
            <Pill tone="brand" className="shrink-0">
              Oily
            </Pill>
          ) : null}
        </div>
        {item.place ? (
          <p className="mt-0.5 text-meta text-muted-foreground">{item.place}</p>
        ) : null}
        {item.isComposable ? (
          <p className="mt-1.5 text-meta text-muted-foreground">
            {item.components.length === 1
              ? "1 component"
              : `${item.components.length} components`}
          </p>
        ) : (
          <MacroChips macros={macrosOf(item)} className="mt-1.5" />
        )}
        {item.notes ? (
          <p className="mt-1 line-clamp-1 text-meta text-muted-foreground">
            {item.notes}
          </p>
        ) : null}
      </button>

      {selectMode ? null : (
        <Button
          variant="danger"
          size="icon"
          aria-label={`Archive ${item.name}`}
          disabled={pending}
          onClick={() => setConfirmOpen(true)}
        >
          <Trash2 className="size-[18px]" strokeWidth={1.5} />
        </Button>
      )}

      <ResponsiveDialog
        open={editing}
        onOpenChange={setEditing}
        title={item.isComposable ? "Edit build-your-own item" : "Edit item"}
      >
        <CatalogForm
          submitLabel="Save changes"
          pending={pending}
          hideMacros={item.isComposable}
          initial={{
            name: item.name,
            place: item.place ?? "",
            notes: item.notes ?? "",
            fat_quality: item.fatQuality ?? "",
            protein_g: item.proteinG ?? null,
            fat_g: item.fatG ?? null,
            carbs_g: item.carbsG ?? null,
            delivery: item.delivery,
            dinner_only: item.dinnerOnly,
            company: item.company ?? "",
            closed_weekdays: parseClosedWeekdays(item.closedWeekdays),
            auto_day_type: item.autoDayType ?? "",
            auto_category: item.autoCategory ?? "",
          }}
          onSubmit={(v) =>
            run(
              () => catalog.updateItem(item._id, v, item.isComposable),
              { success: "Item updated", onDone: () => setEditing(false) },
            )
          }
        />
        {item.isComposable ? (
          <CatalogComponentsEditor itemId={item._id} components={item.components} />
        ) : null}
      </ResponsiveDialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Archive this item?"
        body="It stops appearing in your catalog and in the meal picker. Past meals keep their macros."
        confirmLabel="Archive"
        tone="destructive"
        pending={pending}
        onConfirm={() => run(() => catalog.archiveItem(item._id), { success: "Archived" })}
      />
    </div>
  );
}
