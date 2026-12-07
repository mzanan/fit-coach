"use client";

import Link from "next/link";

import { useAiSetup } from "@/hooks/useAiSetup";
import { cn } from "@/lib/utils";

export function ActiveModelLabel({ className }: { className?: string }) {
  const credential = useAiSetup()?.active;
  if (!credential) return null;

  return (
    <Link
      href="/settings/ai"
      className={cn(
        "text-meta text-muted-foreground transition-colors duration-(--dur-fast) hover:text-foreground",
        className,
      )}
    >
      {credential.model} ({credential.provider})
    </Link>
  );
}
