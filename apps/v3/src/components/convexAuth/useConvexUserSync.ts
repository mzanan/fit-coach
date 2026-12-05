"use client";

import { api } from "@convex/_generated/api";
import { useConvexAuth, useMutation } from "convex/react";
import { useEffect } from "react";
import { toast } from "sonner";

import { cookieGrantsConsent } from "@/lib/consentCookie";

export function useConvexUserSync() {
  const { isAuthenticated } = useConvexAuth();
  const ensureMe = useMutation(api.users.ensureMe);

  useEffect(() => {
    if (!isAuthenticated) return;
    ensureMe({ analyticsConsent: cookieGrantsConsent(document.cookie) }).catch(
      () => toast.error("Could not load your account. Reload to try again."),
    );
  }, [isAuthenticated, ensureMe]);
}
