"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

const COPIED_MS = 1500;

export function useCopyText() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timeout);
  }, [copied]);

  const copy = useCallback((text: string) => {
    if (!navigator.clipboard) {
      toast.error("Clipboard not available");
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(true))
      .catch(() => toast.error("Could not copy"));
  }, []);

  return { copied, copy };
}
