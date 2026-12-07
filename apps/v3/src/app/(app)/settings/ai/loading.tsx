import { AiCardSkeleton } from "@/components/settings/AiCardSkeleton";
import { Page } from "@/components/ui/Page";
import { Skeleton } from "@/components/ui/Skeleton";

export default function AiSettingsLoading() {
  return (
    <Page>
      <div className="flex items-start gap-1">
        <Skeleton className="size-11 rounded-control" />
        <div className="pt-1.5">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="mt-1.5 h-4 w-48" />
        </div>
      </div>
      <AiCardSkeleton />
    </Page>
  );
}
