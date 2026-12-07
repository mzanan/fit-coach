"use client";

import { AiEventsList } from "@/components/settings/AiEventsList";
import { useAiEvents } from "@/components/settings/useAiEvents";
import { Skeleton } from "@/components/ui/Skeleton";

export function AiEventsView() {
  const data = useAiEvents();
  if (!data) return <Skeleton className="h-64 w-full" />;
  return <AiEventsList events={data.events} timezone={data.timezone} />;
}
