"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { CatalogForm } from "@/components/catalog/CatalogForm";
import { ResponsiveDialog } from "@/components/ui/ResponsiveDialog";
import { Button } from "@/components/ui/Button";
import { Fab } from "@/components/ui/Fab";
import { useCatalogMutations } from "@/components/catalog/useCatalogMutations";
import { hasMacros } from "@/lib/macros";
import { useAction } from "@/hooks/useAction";

export function AddCatalogItem({
  variant = "fab",
}: {
  variant?: "fab" | "inline";
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  const catalog = useCatalogMutations();

  return (
    <>
      {variant === "fab" ? (
        <Fab aria-label="Add to catalog" onClick={() => setOpen(true)}>
          <Plus className="size-6" />
        </Fab>
      ) : (
        <Button size="md" onClick={() => setOpen(true)}>
          <Plus className="size-[18px]" strokeWidth={1.5} />
          Add meal
        </Button>
      )}

      <ResponsiveDialog open={open} onOpenChange={setOpen} title="New saved meal">
        <CatalogForm
          submitLabel="Save to catalog"
          pending={pending}
          onSubmit={(v) =>
            run(
              () => catalog.createItem(v),
              {
                success: hasMacros(v)
                  ? "Saved to catalog"
                  : "Saved without macros. Add them to log it as a meal.",
                onDone: () => setOpen(false),
              },
            )
          }
        />
      </ResponsiveDialog>
    </>
  );
}
