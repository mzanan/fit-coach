"use client";

import { api } from "@convex/_generated/api";
import { useConvexAuth } from "convex/react";
import { useQuery } from "convex-helpers/react";

import type { AiSetupView } from "@/types/aiSetup";

export function useAiSetup(): AiSetupView | undefined {
  const { isAuthenticated } = useConvexAuth();
  const { data } = useQuery(
    api.aiCredentials.setup,
    isAuthenticated ? {} : "skip",
  );
  return data;
}
