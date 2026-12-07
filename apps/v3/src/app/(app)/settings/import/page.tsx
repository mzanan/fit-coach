import { MdImportFlow } from "@/components/import/MdImportFlow";
import { MdImportGate } from "@/components/settings/MdImportGate";
import { Page } from "@/components/ui/Page";
import { dayConfig, todayLogicalDay } from "@/lib/dates";
import { ensureProfile } from "@/lib/profile";
import { requireUser } from "@/lib/session";

export default async function MdImportPage() {
  const user = await requireUser();
  const profile = await ensureProfile(user.id);
  const today = todayLogicalDay(dayConfig(profile));

  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="Import from Markdown"
      description="Extract, review, then import. Nothing is saved until you confirm."
      className="flex h-full flex-col"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <MdImportGate>
          <MdImportFlow today={today} />
        </MdImportGate>
      </div>
    </Page>
  );
}
