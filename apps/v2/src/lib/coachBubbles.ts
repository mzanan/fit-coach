import type { DaySummary } from "@/lib/ai/coach";
import { COACH_MAX_DURATION_SECONDS } from "@/lib/constants";
import type {
  CoachMessage,
  CoachMessageStatus,
} from "@/lib/data/coachMessages";

export interface ChatBubble {
  id: string;
  role: "user" | "assistant";
  content: string;
  generated: boolean;
  status: CoachMessageStatus;
  reasoning?: string;
  daySummary?: DaySummary;
  learned?: string[];
  undoable?: boolean;
}

const MAX_FUNCTION_DURATION_MS = (COACH_MAX_DURATION_SECONDS + 30) * 1000;

export function isStaleStream(createdAt: Date): boolean {
  return Date.now() - createdAt.getTime() > MAX_FUNCTION_DURATION_MS;
}

export function toBubbles(messages: CoachMessage[]): ChatBubble[] {
  return messages.map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    generated: message.generated,
    status:
      message.status === "streaming" && isStaleStream(message.created_at)
        ? "stopped"
        : message.status,
    daySummary: message.daySummary,
    learned: message.learned,
    undoable: message.undoable,
  }));
}

export interface ReattachTarget {
  id: string;
  createdAt: Date;
}

export function reattachTarget(
  messages: CoachMessage[],
): ReattachTarget | null {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant" || last.status !== "streaming") {
    return null;
  }
  if (isStaleStream(last.created_at)) return null;
  return { id: last.id, createdAt: last.created_at };
}

export function localBubble(
  role: "user" | "assistant",
  content: string,
): ChatBubble {
  return {
    id: `local-${Date.now()}-${role}`,
    role,
    content,
    generated: true,
    status: "done",
  };
}

export function lastUserBubbleId(bubbles: ChatBubble[]): string | null {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    if (bubbles[i].role === "user") return bubbles[i].id;
  }
  return null;
}
