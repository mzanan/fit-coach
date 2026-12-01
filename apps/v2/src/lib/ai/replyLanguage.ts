import type { ModelRef } from "@/lib/ai/aiCredentials";
import { chat } from "@/lib/ai/provider";
import type { CoachMessage } from "@/lib/data/coachMessages";
import {
  LANGUAGE_DETECT_SYSTEM,
  languageDetectInput,
  parseDetectedLanguage,
  REPLY_LANGUAGE_CONTEXT,
  REPLY_LANGUAGE_MAX_TOKENS,
  REPLY_LANGUAGE_TIMEOUT_MS,
} from "@/lib/replyLanguage";

export async function detectReplyLanguage(
  ref: ModelRef,
  question: string | undefined,
  history: readonly CoachMessage[],
  signal?: AbortSignal,
): Promise<string | null> {
  const latest = question?.trim();
  if (!latest) return null;
  const earlier = history
    .filter((message) => message.role === "user")
    .slice(-REPLY_LANGUAGE_CONTEXT)
    .map((message) => message.content);
  try {
    const answer = await chat(
      ref,
      [
        { role: "system", content: LANGUAGE_DETECT_SYSTEM },
        { role: "user", content: languageDetectInput(latest, earlier) },
      ],
      REPLY_LANGUAGE_MAX_TOKENS,
      AbortSignal.any([AbortSignal.timeout(REPLY_LANGUAGE_TIMEOUT_MS), ...(signal ? [signal] : [])]),
    );
    return parseDetectedLanguage(answer);
  } catch {
    return null;
  }
}
