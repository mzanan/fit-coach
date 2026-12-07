"use client";

import { FileText } from "lucide-react";

import { ChatLanguageField } from "@/components/settings/ChatLanguageField";
import { DiningModeField } from "@/components/settings/DiningModeField";
import { TextRulesForm } from "@/components/settings/TextRulesForm";
import { useProfileMutations } from "@/components/settings/useProfileMutations";
import { ListGroup, ListRow } from "@/components/ui/ListRow";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Surface } from "@/components/ui/Surface";
import { useProfileView } from "@/hooks/useProfileView";
import { COACH_RULES_MAX, SUMMARY_RULES_MAX } from "@/lib/constants";

export function CoachSettings() {
  const view = useProfileView();
  const { updateCoachRules, updateSummaryRules } = useProfileMutations();

  if (!view?.profile) {
    return (
      <>
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </>
    );
  }
  const { profile } = view;

  return (
    <>
      <SectionHeader title="Preferences" />
      <Surface>
        <DiningModeField initial={profile.diningMode ?? null} />
        <div className="hairline-t pt-card mt-card">
          <ChatLanguageField initial={profile.chatLanguage ?? null} />
        </div>
      </Surface>

      <SectionHeader title="Coaching method" />
      <TextRulesForm
        initial={profile.coachRules ?? null}
        action={updateCoachRules}
        maxLength={COACH_RULES_MAX}
        rows={20}
        size="editor"
        mono
        placeholder="Paste the markdown your coach wrote. It replaces the built-in macro and meal rules; the language, length and no-invented-data rules stay."
        ariaLabel="Coach rules"
        savedMessage="Coach rules saved"
        resetMessage="Back to the built-in coaching rules"
        resetLabel="Use the built-in rules"
        confirmTitle="Drop your coaching rules?"
        confirmBody="The coach goes back to the built-in macro and meal rules. What you pasted is deleted."
      />

      <SectionHeader title="Weekly summary" />
      <TextRulesForm
        initial={profile.summaryRules ?? null}
        action={updateSummaryRules}
        maxLength={SUMMARY_RULES_MAX}
        rows={8}
        size="md"
        mono
        placeholder="What should your weekly summary focus on? Default: this week's diet and training adherence, plus overall progress since you started, from your InBody scans."
        ariaLabel="Summary rules"
        savedMessage="Summary rules saved"
        resetMessage="Back to the default weekly summary"
        resetLabel="Use the default summary"
        confirmTitle="Drop your summary rules?"
        confirmBody="The coach goes back to the default weekly summary shape. What you wrote is deleted."
      />

      <ListGroup>
        <ListRow
          href="/settings/import"
          icon={FileText}
          label="Import from Markdown"
          hint="Paste a notes file instead of typing rules"
        />
      </ListGroup>
    </>
  );
}
