"use client";

import { api } from "@convex/_generated/api";
import { useMutation } from "convex/react";
import { useEffect } from "react";
import { toast } from "sonner";

import { convexErrorText } from "@/lib/convexErrorText";

export function useEnsureDay(today: string | null) {
  const ensure = useMutation(api.days.ensure);

  useEffect(() => {
    if (!today) return;
    ensure({ day: today }).catch((error: unknown) => {
      toast.error(convexErrorText(error, "Could not set up today"));
    });
  }, [ensure, today]);
}
