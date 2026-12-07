"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { MacroChips } from "@/components/ui/MacroChips";
import { Pill } from "@/components/ui/Pill";
import {
  CatalogComponentForm,
  type CatalogComponentFormValues,
} from "@/components/catalog/CatalogComponentForm";
import { useCatalogMutations } from "@/components/catalog/useCatalogMutations";
import { macrosOf } from "@/lib/mealFields";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { useAction } from "@/hooks/useAction";

type Component = Doc<"catalogItems">["components"][number];

function CatalogComponentRow({
  itemId,
  component,
}: {
  itemId: Id<"catalogItems">;
  component: Component;
}) {
  const { pending, run } = useAction();
  const catalog = useCatalogMutations();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (editing) {
    return (
      <CatalogComponentForm
        submitLabel="Save component"
        pending={pending}
        initial={{
          name: component.name,
          group_name: component.groupName as CatalogComponentFormValues["group_name"],
          fat_quality: component.fatQuality ?? "",
          protein_g: component.proteinG,
          fat_g: component.fatG,
          carbs_g: component.carbsG,
        }}
        onCancel={() => setEditing(false)}
        onSubmit={(v) =>
          run(
            () => catalog.updateComponent(itemId, component.key, v),
            { onDone: () => setEditing(false) },
          )
        }
      />
    );
  }

  if (confirmingDelete) {
    return (
      <div className="rounded-lg bg-well px-3 py-2.5">
        <p className="text-body">Remove {component.name}?</p>
        <p className="mt-0.5 text-meta text-muted-foreground">
          It is removed from this build-your-own item. Past meals keep their macros.
        </p>
        <div className="mt-2.5 flex gap-2">
          <Button
            variant="destructive"
            size="sm"
            disabled={pending}
            onClick={() => run(() => catalog.removeComponent(itemId, component.key))}
          >
            Remove
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => setConfirmingDelete(false)}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 rounded-lg bg-well px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-body">{component.name}</span>
          {component.fatQuality === "oily" ? <Pill tone="brand">Oily</Pill> : null}
        </div>
        <MacroChips macros={macrosOf(component)} className="mt-0.5" />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${component.name}`}
          onClick={() => setEditing(true)}
        >
          <Pencil className="size-[18px]" strokeWidth={1.5} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove ${component.name}`}
          onClick={() => setConfirmingDelete(true)}
        >
          <Trash2 className="size-[18px]" strokeWidth={1.5} />
        </Button>
      </div>
    </div>
  );
}

export function CatalogComponentsEditor({
  itemId,
  components,
}: {
  itemId: Id<"catalogItems">;
  components: Component[];
}) {
  const { pending, run } = useAction();
  const catalog = useCatalogMutations();
  const [adding, setAdding] = useState(false);

  return (
    <div className="mt-5">
      <p className="eyebrow mb-2">Components</p>

      <div className="space-y-2">
        {components.map((c) => (
          <CatalogComponentRow key={c.key} itemId={itemId} component={c} />
        ))}
      </div>

      {adding ? (
        <div className="mt-2">
          <CatalogComponentForm
            submitLabel="Add component"
            pending={pending}
            onCancel={() => setAdding(false)}
            onSubmit={(v) =>
              run(
                () => catalog.addComponent(itemId, v),
                { onDone: () => setAdding(false) },
              )
            }
          />
        </div>
      ) : (
        <Button
          variant="outline"
          size="md"
          className="mt-2 w-full"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" />
          Add component
        </Button>
      )}
    </div>
  );
}
