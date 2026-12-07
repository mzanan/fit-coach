import { TargetsSettings } from "@/components/settings/TargetsSettings";
import { Page } from "@/components/ui/Page";

export default function TargetsPage() {
  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="Macro targets"
      description="What Today measures your intake against."
    >
      <TargetsSettings />
    </Page>
  );
}
