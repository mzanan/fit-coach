import { CoachSettings } from "@/components/settings/CoachSettings";
import { Page } from "@/components/ui/Page";

export default function CoachRulesPage() {
  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="Coach rules"
      description="The method the coach follows. Paste your own to replace the built-in macro and meal rules."
    >
      <CoachSettings />
    </Page>
  );
}
