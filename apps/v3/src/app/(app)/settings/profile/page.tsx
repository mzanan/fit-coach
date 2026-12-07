import { ProfileSettings } from "@/components/settings/ProfileSettings";
import { Page } from "@/components/ui/Page";

export default function ProfileSettingsPage() {
  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="Profile"
      description="Used for body metrics and when your day rolls over."
    >
      <ProfileSettings />
    </Page>
  );
}
