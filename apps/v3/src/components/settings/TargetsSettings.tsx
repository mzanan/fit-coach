"use client";

import { TargetsForm } from "@/components/settings/TargetsForm";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfileView } from "@/hooks/useProfileView";

export function TargetsSettings() {
  const view = useProfileView();
  if (!view) return <Skeleton className="h-96 w-full" />;
  return <TargetsForm targets={view.targets} />;
}
