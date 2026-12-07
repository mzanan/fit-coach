"use client";

import { api } from "@convex/_generated/api";
import { useAction } from "convex/react";
import { useEffect, useState } from "react";

import { useAiSetup } from "@/hooks/useAiSetup";
import type { StructuredSupport } from "@/types/aiSetup";

interface CheckedSupport {
  key: string;
  value: StructuredSupport;
}

export function useMdImportGate(): StructuredSupport | undefined {
  const setup = useAiSetup();
  const checkSupport = useAction(api.aiKeys.structuredSupport);
  const [checked, setChecked] = useState<CheckedSupport | null>(null);
  const provider = setup?.active?.provider;
  const model = setup?.active?.model;
  const key = provider && model ? `${provider}:${model}` : null;

  useEffect(() => {
    if (!provider || !model || !key) return;
    let cancelled = false;
    checkSupport({})
      .then((value) => {
        if (!cancelled) setChecked({ key, value });
      })
      .catch(() => {
        if (!cancelled) {
          setChecked({ key, value: { status: "unknown", provider, model } });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [provider, model, key, checkSupport]);

  if (setup === undefined) return undefined;
  if (!key) return { status: "none" };
  return checked?.key === key ? checked.value : undefined;
}
