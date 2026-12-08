import type { CoachMessageLike } from "@/lib/coachTurnView";

export interface CoachLiveView {
  id: string;
  order: number;
  text: string;
}

const LIVE_STEP_ORDER = Number.MAX_SAFE_INTEGER;

export function withLiveMessages(
  messages: CoachMessageLike[],
  live: CoachLiveView[],
): CoachMessageLike[] {
  if (!live.length) return messages;
  const streamed = live
    .filter((row) => row.text)
    .map((row): CoachMessageLike => ({
      id: `live-${row.id}`,
      role: "assistant",
      order: row.order,
      stepOrder: LIVE_STEP_ORDER,
      text: row.text,
      parts: [{ type: "text", text: row.text, state: "streaming" }],
    }));
  return [...messages, ...streamed];
}
