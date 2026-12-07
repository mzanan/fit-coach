"use client";

import { AiCard } from "@/components/settings/AiCard";
import { AiCardSkeleton } from "@/components/settings/AiCardSkeleton";
import { useAiSetup } from "@/hooks/useAiSetup";

export function AiSettings() {
  const setup = useAiSetup();
  return setup ? <AiCard setup={setup} /> : <AiCardSkeleton />;
}
