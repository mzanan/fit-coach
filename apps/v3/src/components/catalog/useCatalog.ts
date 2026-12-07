"use client";

import { api } from "@convex/_generated/api";
import { useQuery } from "convex-helpers/react";

import { useAccountReady } from "@/hooks/useAccountReady";

export function useCatalog() {
  const ready = useAccountReady();
  const { data } = useQuery(api.catalog.list, ready ? {} : "skip");
  return data;
}
