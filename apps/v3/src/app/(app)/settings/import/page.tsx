import { MdImportView } from "@/components/import/MdImportView";
import { Page } from "@/components/ui/Page";

export default function MdImportPage() {
  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="Import from Markdown"
      description="Extract, review, then import. Nothing is saved until you confirm."
      className="flex h-full flex-col"
    >
      <MdImportView />
    </Page>
  );
}
