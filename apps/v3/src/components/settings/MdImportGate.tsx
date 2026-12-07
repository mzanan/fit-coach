"use client";

import Link from "next/link";

import { ImportGateSkeleton } from "@/components/settings/ImportGateSkeleton";
import { useMdImportGate } from "@/components/settings/useMdImportGate";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PROVIDER_LABEL } from "@/lib/ai/options";

export function MdImportGate({ children }: { children: React.ReactNode }) {
  const support = useMdImportGate();

  if (!support) return <ImportGateSkeleton />;

  if (support.status === "none") {
    return (
      <EmptyState
        title="Import needs your AI key"
        body="Add an API key to extract meals and workouts from a Markdown log."
        action={
          <Button variant="solid" asChild>
            <Link href="/settings/ai">Set up AI</Link>
          </Button>
        }
      />
    );
  }

  if (support.status === "unknown") {
    return (
      <EmptyState
        title="Could not check your model"
        body={`${PROVIDER_LABEL[support.provider]} did not answer the capability check. Reload to retry.`}
      />
    );
  }

  if (support.status === "unsupported") {
    return (
      <EmptyState
        title="Your model can't run the import"
        body={`${support.model} has no provider with structured output. Pick a model with the JSON badge.`}
        action={
          <Button variant="solid" asChild>
            <Link href="/settings/ai">Change model</Link>
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
}
