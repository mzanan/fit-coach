"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ChipRow } from "@/components/ui/ChipRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { MacroChips } from "@/components/ui/MacroChips";
import { Pill } from "@/components/ui/Pill";
import { COMPONENT_GROUPS } from "@/lib/constants";
import { sumMacros } from "@/lib/macros";
import { macrosOf } from "@/lib/mealFields";
import type { Doc } from "@convex/_generated/dataModel";
import { cn } from "@/lib/utils";

export function BowlBuilder({
  items,
  pending,
  onAdd,
}: {
  items: Doc<"catalogItems">[];
  pending: boolean;
  onAdd: (input: {
    itemId: Doc<"catalogItems">["_id"];
    componentKeys: string[];
  }) => void;
}) {
  const [itemId, setItemId] = useState<string>(items[0]?._id ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const item = items.find((i) => i._id === itemId);

  if (!item) {
    return (
      <EmptyState
        size="sm"
        title="No build-your-own meals yet"
        body="Mark a catalog item as build your own to use this."
      />
    );
  }

  const chosen = item.components.filter((c) => selected.has(c.key));
  const totals = sumMacros(chosen.map(macrosOf));

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div>
      {items.length > 1 ? (
        <ChipRow
          className="mb-3 -mx-5 px-5 sm:mx-0 sm:px-0"
          ariaLabel="Bowl"
          tone="neutral"
          options={items.map((i) => ({ value: i._id, label: i.name }))}
          value={itemId}
          onChange={(v) => {
            setItemId(v);
            setSelected(new Set());
          }}
        />
      ) : null}

      <div className="space-y-3">
        {COMPONENT_GROUPS.map((group) => {
          const comps = item.components.filter(
            (c) => c.groupName === group.key,
          );
          if (comps.length === 0) return null;
          return (
            <div key={group.key}>
              <p className="eyebrow mb-2">{group.label}</p>
              <div className="flex flex-wrap gap-2">
                {comps.map((c) => {
                  const on = selected.has(c.key);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => toggle(c.key)}
                      className={cn(
                        "min-h-14 rounded-control border px-3 py-2 text-left text-body transition-[background-color,border-color] duration-(--dur-fast) ease-(--ease-out-soft) active:bg-overlay focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        on
                          ? "border-brand-line bg-brand-soft"
                          : "border-hairline-strong",
                      )}
                    >
                      <div className="flex items-center gap-1.5 font-medium">
                        {c.name}
                        {c.fatQuality === "oily" ? (
                          <Pill tone="brand">Oily</Pill>
                        ) : null}
                      </div>
                      <MacroChips macros={macrosOf(c)} className="mt-0.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-0 mt-4 bg-card pt-2">
        <MacroChips macros={totals} className="mb-2 justify-center" />
        <Button
          size="lg"
          className="w-full"
          disabled={pending || chosen.length === 0}
          onClick={() => onAdd({ itemId: item._id, componentKeys: [...selected] })}
        >
          {pending ? "Adding..." : `Add bowl (${chosen.length})`}
        </Button>
      </div>
    </div>
  );
}
