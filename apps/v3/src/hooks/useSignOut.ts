"use client";

import { useClerk } from "@clerk/nextjs";
import { useCallback, useState } from "react";

import { resetAnalytics } from "@/lib/consent";
import { HOME_PATH } from "@/lib/routeAccess";

export function useSignOut() {
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    resetAnalytics();
    try {
      await signOut({ redirectUrl: HOME_PATH });
    } finally {
      setBusy(false);
    }
  }, [signOut]);

  return { busy, signOut: run };
}
