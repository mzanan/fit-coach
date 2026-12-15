import {
  aiErrorReply,
  failedAfterWriteReply,
  leadWith,
} from "@/lib/ai/coachReplyText";
import type { PendingPreview } from "@/types/coachPreview";
import type { MacroLine } from "@/lib/macros";

export interface CoachDaySummary {
  lines: MacroLine[];
  kcal: number;
  kcalTarget: number;
  day?: string;
  dayLabel?: string;
}

export interface CoachTurnView {
  runId: string;
  order: number;
  ended: boolean;
  outcome: string | null;
  hiddenPrompt: boolean;
  ruleBased: boolean;
  receipts: string;
  notice: string;
  warning: string;
  failure: string | null;
  learned: string[];
  daySummary?: CoachDaySummary;
  undone: boolean;
}

export interface CoachApprovalView {
  approvalIds: string[];
  previews: PendingPreview[];
}

export const STOPPED_MID_ANSWER = "(stopped before an answer began)";

export function answerText(
  turn: CoachTurnView | undefined,
  streamed: string,
): string {
  if (!turn?.ended) return streamed;
  if (turn.outcome === "failed") {
    if (turn.receipts) {
      return leadWith(
        turn.receipts,
        streamed.trim() ? streamed : failedAfterWriteReply(),
      );
    }
    return turn.failure ?? aiErrorReply();
  }
  if (turn.outcome === "stopped" && !streamed.trim()) {
    return leadWith(turn.receipts, STOPPED_MID_ANSWER);
  }
  const body = streamed.trim()
    ? leadWith(turn.notice, streamed + turn.warning)
    : "";
  return body ? leadWith(turn.receipts, body) : turn.receipts || streamed;
}

export interface CoachMessageLike {
  id: string;
  role: string;
  order: number;
  stepOrder: number;
  text: string;
  parts: { type: string; text?: string; state?: string }[];
}

export interface CoachBubble {
  id: string;
  role: "user" | "assistant";
  content: string;
  generated: boolean;
  status: "done" | "stopped" | "streaming";
  reasoning?: string;
  daySummary?: CoachDaySummary;
  learned?: string[];
  undoable?: boolean;
  runId?: string;
}

export interface CoachChatView {
  bubbles: CoachBubble[];
  busy: boolean;
  status: string | null;
  lastUserId: string | null;
}

const TOOL_STATUS: Record<string, string> = {
  get_today: "Reading today's meals and targets",
  search_catalog: "Searching your catalog",
  get_workouts: "Reading your recent workouts",
  get_body_scans: "Reading your body scans",
  get_progress_overview: "Reading your full progress history",
  log_meal: "Preparing to log a meal",
};

export const THINKING_STATUS = "Thinking";

const OPEN_TOOL_STATES = new Set(["input-streaming", "input-available"]);

function toolStatus(messages: CoachMessageLike[]): string {
  const parts = messages.flatMap((message) => message.parts);
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (part.type === "text" && part.text?.trim()) return "";
    if (
      part.type.startsWith("tool-") &&
      OPEN_TOOL_STATES.has(part.state ?? "")
    ) {
      return TOOL_STATUS[part.type.slice("tool-".length)] ?? THINKING_STATUS;
    }
  }
  return THINKING_STATUS;
}

function reasoningOf(messages: CoachMessageLike[]): string | undefined {
  const text = messages
    .flatMap((message) => message.parts)
    .filter((part) => part.type === "reasoning")
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  return text || undefined;
}

function assistantBubble(
  replies: CoachMessageLike[],
  turn: CoachTurnView | undefined,
): CoachBubble {
  const streamed = replies
    .map((message) => message.text)
    .filter((text) => text.trim())
    .join("\n\n");
  const ended = !turn || turn.ended;
  return {
    id: replies[0]?.id ?? `turn-${turn?.runId}`,
    role: "assistant",
    content: turn ? answerText(turn, streamed) : streamed,
    generated: !turn?.ruleBased,
    status: !ended
      ? "streaming"
      : turn?.outcome === "stopped"
        ? "stopped"
        : "done",
    reasoning: reasoningOf(replies),
    daySummary: turn?.daySummary,
    learned: turn?.learned.length ? turn.learned : undefined,
    undoable: Boolean(ended && turn?.receipts && !turn.undone),
    runId: turn?.runId,
  };
}

export function coachChatView(
  messages: CoachMessageLike[],
  turns: CoachTurnView[],
  approvalPending: boolean,
): CoachChatView {
  const turnByOrder = new Map(turns.map((turn) => [turn.order, turn]));
  const byOrder = new Map<number, CoachMessageLike[]>();
  for (const message of [...messages].sort(
    (a, b) => a.order - b.order || a.stepOrder - b.stepOrder,
  )) {
    byOrder.set(message.order, [
      ...(byOrder.get(message.order) ?? []),
      message,
    ]);
  }
  const bubbles: CoachBubble[] = [];
  let status: string | null = null;
  for (const [order, group] of byOrder) {
    const turn = turnByOrder.get(order);
    for (const message of group) {
      if (
        message.role === "user" &&
        !turn?.hiddenPrompt &&
        message.text.trim()
      ) {
        bubbles.push({
          id: message.id,
          role: "user",
          content: message.text,
          generated: true,
          status: "done",
        });
      }
    }
    const replies = group.filter((message) => message.role === "assistant");
    const open = turn !== undefined && !turn.ended;
    if (open && !approvalPending) status = toolStatus(replies);
    if (!replies.length && !(turn?.ended && turn.outcome !== "replaced"))
      continue;
    const bubble = assistantBubble(replies, turn);
    if (bubble.content.trim()) bubbles.push(bubble);
  }
  const latest = turns.reduce<CoachTurnView | undefined>(
    (current, turn) =>
      !current || turn.order > current.order ? turn : current,
    undefined,
  );
  const busy = Boolean(latest && !latest.ended && !approvalPending);
  const lastUser = [...bubbles]
    .reverse()
    .find((bubble) => bubble.role === "user");
  return {
    bubbles,
    busy,
    status: busy ? status || null : null,
    lastUserId: lastUser?.id ?? null,
  };
}
