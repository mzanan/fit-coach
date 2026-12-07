"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useProfileMutations } from "@/components/settings/useProfileMutations";
import { CHAT_LANGUAGE_MAX } from "@/lib/constants";
import { useAction } from "@/hooks/useAction";

export function ChatLanguageField({ initial }: { initial: string | null }) {
  const { pending, run } = useAction();
  const { updateChatLanguage } = useProfileMutations();
  const [language, setLanguage] = useState(initial ?? "");

  return (
    <div>
      <p className="text-body font-medium">Chat language</p>
      <p className="mt-0.5 mb-card text-meta text-muted-foreground">
        The language the coach writes app-generated messages in, like the
        weekly summary request. Detected once from your own messages and never
        changed again on its own. What you set here always wins.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateChatLanguage({ language }), { success: "Saved" });
        }}
        className="flex items-center gap-2"
      >
        <Input
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          placeholder="Spanish"
          maxLength={CHAT_LANGUAGE_MAX}
          aria-label="Chat language"
          className="max-w-60"
        />
        <Button type="submit" pending={pending}>
          Save
        </Button>
      </form>
    </div>
  );
}
