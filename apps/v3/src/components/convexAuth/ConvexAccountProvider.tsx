"use client";

import { AccountReadyContext } from "@/components/convexAuth/accountReadyContext";
import { useConvexUserSync } from "@/components/convexAuth/useConvexUserSync";

export function ConvexAccountProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const ready = useConvexUserSync();
  return (
    <AccountReadyContext.Provider value={ready}>
      {children}
    </AccountReadyContext.Provider>
  );
}
