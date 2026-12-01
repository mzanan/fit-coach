import { modelMessageSchema, type ModelMessage } from "ai";
import { z } from "zod";

import { contentParts, type MessagePart } from "@/lib/ai/messageParts";
import { WRITE_TOOLS } from "@/lib/constants";

export const HISTORY_RESULT_TOOLS: ReadonlySet<string> = new Set(WRITE_TOOLS);

const LEFT_OUT = {
  type: "text" as const,
  value:
    "Read result left out of the history; call the tool again for current data.",
};

const storedParts = z.array(modelMessageSchema).min(1);

function idsOf(
  messages: ModelMessage[],
  role: string,
  type: string,
): Set<unknown> {
  return new Set(
    messages
      .filter((message) => message.role === role)
      .flatMap(contentParts)
      .filter((part) => part.type === type)
      .map((part) => part.toolCallId),
  );
}

function hasText(part: MessagePart): boolean {
  return typeof part.text === "string" && part.text.trim().length > 0;
}

export function turnToolParts(
  messages: ModelMessage[],
  keepResultsOf: ReadonlySet<string>,
): ModelMessage[] {
  const calls = idsOf(messages, "assistant", "tool-call");
  const results = idsOf(messages, "tool", "tool-result");
  const paired = (part: MessagePart) =>
    calls.has(part.toolCallId) && results.has(part.toolCallId);

  return messages.flatMap((message): ModelMessage[] => {
    if (message.role === "assistant") {
      if (typeof message.content === "string") {
        return message.content.trim()
          ? [{ role: "assistant", content: message.content }]
          : [];
      }
      const content = contentParts(message).flatMap((part): MessagePart[] => {
        if (part.type === "text")
          return hasText(part) ? [{ type: "text", text: part.text }] : [];
        if (part.type !== "tool-call" || !paired(part)) return [];
        return [
          {
            type: "tool-call",
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            input: part.input,
          },
        ];
      });
      return content.length
        ? [{ role: "assistant", content } as ModelMessage]
        : [];
    }
    if (message.role === "tool") {
      const content = contentParts(message)
        .filter((part) => part.type === "tool-result" && paired(part))
        .map((part) => ({
          type: "tool-result",
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          output: keepResultsOf.has(String(part.toolName))
            ? part.output
            : LEFT_OUT,
        }));
      return content.length ? [{ role: "tool", content } as ModelMessage] : [];
    }
    return [];
  });
}

function endsWithAnswer(messages: ModelMessage[]): boolean {
  const last = messages.at(-1);
  if (!last || last.role !== "assistant") return false;
  if (typeof last.content === "string") return last.content.trim().length > 0;
  return contentParts(last).some((part) => part.type === "text");
}

function withoutText(message: ModelMessage): ModelMessage[] {
  if (typeof message.content === "string") return [];
  const content = contentParts(message).filter((part) => part.type !== "text");
  return content.length ? [{ ...message, content } as ModelMessage] : [];
}

export function answerOf(messages: ModelMessage[]): string {
  if (!endsWithAnswer(messages)) return "";
  const last = messages.at(-1) as ModelMessage;
  if (typeof last.content === "string") return last.content;
  return contentParts(last)
    .filter(hasText)
    .map((part) => String(part.text))
    .join("\n\n");
}

export function withFinalAnswer(
  messages: ModelMessage[],
  answer: string,
): ModelMessage[] {
  const last = messages.at(-1);
  const kept =
    last && endsWithAnswer(messages)
      ? [...messages.slice(0, -1), ...withoutText(last)]
      : messages;
  return answer.trim() ? [...kept, { role: "assistant", content: answer }] : kept;
}

export function replayAssistant(
  content: string,
  toolParts: ModelMessage[] | undefined,
): ModelMessage[] {
  if (!toolParts?.length) return [{ role: "assistant", content }];
  return endsWithAnswer(toolParts)
    ? toolParts
    : [...toolParts, { role: "assistant", content }];
}

export function textTurns(messages: ModelMessage[]): ModelMessage[] {
  return messages.flatMap((message): ModelMessage[] => {
    if (message.role === "tool") return [];
    if (message.role !== "assistant" || typeof message.content === "string")
      return [message];
    const text = contentParts(message)
      .filter(hasText)
      .map((part) => String(part.text))
      .join("\n\n");
    return text ? [{ role: "assistant", content: text }] : [];
  });
}

export function serializeToolParts(
  toolParts: ModelMessage[] | undefined,
): string | null {
  return toolParts?.length ? JSON.stringify(toolParts) : null;
}

export function parseToolParts(raw: string | null): ModelMessage[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = storedParts.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
