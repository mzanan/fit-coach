import { InbodySettings } from "@/components/settings/InbodySettings";
import { Page } from "@/components/ui/Page";

export default function ScanSettingsPage() {
  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="InBody scan"
      description="Import a result sheet. The values are read for you."
    >
      <InbodySettings />
    </Page>
  );
}
