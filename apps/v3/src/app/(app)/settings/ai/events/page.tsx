import { AiEventsView } from "@/components/settings/AiEventsView";
import { Page } from "@/components/ui/Page";

export default function AiEventsPage() {
  return (
    <Page
      backHref="/settings/ai"
      backLabel="Back to AI"
      title="Activity"
      description="What the AI layer did behind the scenes, most recent first."
    >
      <AiEventsView />
    </Page>
  );
}
