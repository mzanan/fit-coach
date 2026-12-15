"use client";

import { api } from "@convex/_generated/api";
import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { cookieGrantsConsent } from "@/lib/consentCookie";
import { deviceTimezone } from "@/lib/dates";

export function useConvexUserSync(): boolean {
  const { isAuthenticated } = useConvexAuth();
  const ensureMe = useMutation(api.users.ensureMe);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    ensureMe({
      analyticsConsent: cookieGrantsConsent(document.cookie),
      timezone: deviceTimezone(),
    })
      .then(() => {
        if (active) setSynced(true);
      })
      .catch(() =>
        toast.error("Could not load your account. Reload to try again."),
      );
    return () => {
      active = false;
      setSynced(false);
    };
  }, [isAuthenticated, ensureMe]);

  return isAuthenticated && synced;
}
