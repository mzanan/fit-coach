import { SettingsView } from "@/components/settings/SettingsView";
import { requireUser } from "@/lib/session";

export default async function SettingsPage() {
  const user = await requireUser();
  return <SettingsView email={user.email} />;
}
