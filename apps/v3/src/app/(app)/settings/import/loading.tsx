import { ImportGateSkeleton } from "@/components/settings/ImportGateSkeleton";
import { Page } from "@/components/ui/Page";
import { Skeleton } from "@/components/ui/Skeleton";

export default function ImportLoading() {
  return (
    <Page>
      <div className="flex items-start gap-1">
        <Skeleton className="size-11 rounded-control" />
        <div className="pt-1.5">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="mt-1.5 h-4 w-72" />
        </div>
      </div>
      <ImportGateSkeleton />
    </Page>
  );
}
