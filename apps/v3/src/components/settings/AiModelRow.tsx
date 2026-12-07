"use client";

import { Sparkles } from "lucide-react";

import { ListRow } from "@/components/ui/ListRow";
import { useAiSetup } from "@/hooks/useAiSetup";
import { activeModelSummary } from "@/lib/ai/modelLabel";

export function AiModelRow() {
  const setup = useAiSetup();

  return (
    <ListRow
      href="/settings/ai"
      icon={Sparkles}
      label="AI model"
      value={activeModelSummary(setup)}
    />
  );
}
