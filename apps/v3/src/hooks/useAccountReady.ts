"use client";

import { useContext } from "react";

import { AccountReadyContext } from "@/components/convexAuth/accountReadyContext";

export function useAccountReady(): boolean {
  return useContext(AccountReadyContext);
}
