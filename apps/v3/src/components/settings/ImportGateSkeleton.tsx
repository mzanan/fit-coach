import { Skeleton } from "@/components/ui/Skeleton";
import { Surface } from "@/components/ui/Surface";

export function ImportGateSkeleton() {
  return (
    <Surface>
      <Skeleton className="h-40 w-full" />
      <div className="mt-card grid grid-cols-2 gap-2">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    </Surface>
  );
}
