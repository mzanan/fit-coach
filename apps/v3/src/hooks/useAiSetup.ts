"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import type { AiSetupView } from "@/types/aiSetup";
import { useAccountReady } from "@/hooks/useAccountReady";

export function useAiSetup(): AiSetupView | undefined {
  const ready = useAccountReady();
  const { data } = useQuery(api.aiCredentials.setup, ready ? {} : "skip");
  return data;
}
