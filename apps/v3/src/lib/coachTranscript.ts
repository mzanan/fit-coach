import type { CoachBubble } from "@/lib/coachTurnView";

const SPEAKER: Record<CoachBubble["role"], string> = {
  user: "Me",
  assistant: "Coach",
};

export function coachTranscript(bubbles: readonly CoachBubble[]): string {
  return bubbles
    .filter((bubble) => bubble.content.trim())
    .map((bubble) => `${SPEAKER[bubble.role]}: ${bubble.content.trim()}`)
    .join("\n\n");
}
