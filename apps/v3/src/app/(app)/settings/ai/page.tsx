import { History } from "lucide-react";

import { AiSettings } from "@/components/settings/AiSettings";
import { ListGroup, ListRow } from "@/components/ui/ListRow";
import { Page } from "@/components/ui/Page";

export default function AiSettingsPage() {
  return (
    <Page
      backHref="/settings"
      backLabel="Back to settings"
      title="AI"
      description="Bring your own API key and pick the provider and model behind the coach."
    >
      <AiSettings />
      <ListGroup className="mt-block">
        <ListRow href="/settings/ai/events" icon={History} label="Activity" />
      </ListGroup>
    </Page>
  );
}
