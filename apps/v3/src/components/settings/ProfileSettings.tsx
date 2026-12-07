"use client";

import { ProfileForm } from "@/components/settings/ProfileForm";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfileView } from "@/hooks/useProfileView";

export function ProfileSettings() {
  const view = useProfileView();
  if (!view?.profile) return <Skeleton className="h-96 w-full" />;
  return <ProfileForm profile={view.profile} />;
}
