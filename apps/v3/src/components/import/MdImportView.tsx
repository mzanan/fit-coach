"use client";

import { MdImportFlow } from "@/components/import/MdImportFlow";
import { ImportGateSkeleton } from "@/components/settings/ImportGateSkeleton";
import { MdImportGate } from "@/components/settings/MdImportGate";
import { useProfileView } from "@/hooks/useProfileView";

export function MdImportView() {
  const view = useProfileView();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {view ? (
        <MdImportGate>
          <MdImportFlow today={view.today} />
        </MdImportGate>
      ) : (
        <ImportGateSkeleton />
      )}
    </div>
  );
}
