import { modelMessageSchema, type ModelMessage } from "ai";
import { z } from "zod";
import type {
  LegacyChatExchange,
  LegacyChatMessage,
} from "../../convex/model/legacyChat";
import type { RejectedRow } from "./batches";
import type { CoachMessageRow } from "./rows";

export const CHAT_TEXT_MAX_BYTES = 64 * 1024;
export const CHAT_TOOL_VALUE_MAX_BYTES = 32 * 1024;
export const CHAT_REPLY_MAX_BYTES = 384 * 1024;

export const CLIPPED_NOTE =
  "\n\n[Truncated in the import: the original message was longer.]";

const storedParts = z.array(modelMessageSchema).min(1);
const encoder = new TextEncoder();

type Part = Record<string, unknown>;

export interface CoachHistory {
  exchanges: LegacyChatExchange[];
  legacyIds: string[];
  ignored: { notGenerated: number; streaming: number; empty: number };
  clipped: string[];
  plainText: RejectedRow[];
}

function bytesOf(value: unknown): number {
  return encoder.encode(
    typeof value === "string" ? value : (JSON.stringify(value) ?? ""),
  ).length;
}

export function clipText(text: string, maxBytes = CHAT_TEXT_MAX_BYTES): string {
  if (bytesOf(text) <= maxBytes) return text;
  const room = new Uint8Array(Math.max(0, maxBytes - bytesOf(CLIPPED_NOTE)));
  const { read } = encoder.encodeInto(text, room);
  return `${text.slice(0, read)}${CLIPPED_NOTE}`;
}

export function parseStoredParts(raw: string | null): ModelMessage[] | null {
  if (!raw) return null;
  try {
    const parsed = storedParts.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function leftOutOutput(bytes: number) {
  return {
    type: "text",
    value: `Tool result left out of the imported history: it was ${bytes} bytes.`,
  };
}

function leftOutInput(bytes: number) {
  return {
    omitted: `Tool input left out of the imported history: it was ${bytes} bytes.`,
  };
}

function clipPart(part: Part): Part {
  if (part.type === "text" && typeof part.text === "string")
    return { ...part, text: clipText(part.text) };
  if (part.type === "tool-call") {
    const bytes = bytesOf(part.input ?? null);
    return bytes > CHAT_TOOL_VALUE_MAX_BYTES
      ? { ...part, input: leftOutInput(bytes) }
      : part;
  }
  if (part.type === "tool-result") {
    const bytes = bytesOf(part.output ?? null);
    return bytes > CHAT_TOOL_VALUE_MAX_BYTES
      ? { ...part, output: leftOutOutput(bytes) }
      : part;
  }
  return part;
}

export function clipMessages(messages: ModelMessage[]): ModelMessage[] {
  return messages.map((message) => {
    if (typeof message.content === "string")
      return { ...message, content: clipText(message.content) } as ModelMessage;
    return {
      ...message,
      content: (message.content as Part[]).map(clipPart),
    } as ModelMessage;
  });
}

function compareRows(a: CoachMessageRow, b: CoachMessageRow): number {
  return (
    a.created_at.getTime() - b.created_at.getTime() ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

interface MappedMessage {
  message: LegacyChatMessage;
  clipped: boolean;
  plainText?: string;
}

function packed(
  row: CoachMessageRow,
  messages: ModelMessage[],
): LegacyChatMessage {
  return {
    legacyId: row.id,
    createdAt: row.created_at.getTime(),
    messages: JSON.stringify(messages),
  };
}

function plainAssistant(row: CoachMessageRow, plainText?: string) {
  const content = clipText(row.content);
  return {
    message: packed(row, [{ role: "assistant", content }]),
    clipped: content !== row.content,
    plainText,
  };
}

export function mapCoachMessage(row: CoachMessageRow): MappedMessage {
  if (row.role === "user") {
    const content = clipText(row.content);
    return {
      message: packed(row, [{ role: "user", content }]),
      clipped: content !== row.content,
    };
  }
  if (row.status === "stopped" || !row.tool_parts) return plainAssistant(row);
  const parts = parseStoredParts(row.tool_parts);
  if (!parts)
    return plainAssistant(row, "tool_parts is not a valid message list");
  const clipped = clipMessages(parts);
  const bytes = bytesOf(clipped);
  if (bytes > CHAT_REPLY_MAX_BYTES)
    return plainAssistant(
      row,
      `tool_parts is ${bytes} bytes after trimming; the limit is ${CHAT_REPLY_MAX_BYTES}`,
    );
  return {
    message: packed(row, clipped),
    clipped: bytesOf(parts) !== bytes,
  };
}

function hasContent(row: CoachMessageRow): boolean {
  return (
    row.content.trim().length > 0 ||
    (row.role !== "user" && row.status !== "stopped" && !!row.tool_parts)
  );
}

export function mapCoachHistory(
  rows: readonly CoachMessageRow[],
): CoachHistory {
  const history: CoachHistory = {
    exchanges: [],
    legacyIds: [],
    ignored: { notGenerated: 0, streaming: 0, empty: 0 },
    clipped: [],
    plainText: [],
  };
  let open: LegacyChatExchange | null = null;
  for (const row of [...rows].sort(compareRows)) {
    if (!row.generated) {
      history.ignored.notGenerated += 1;
      continue;
    }
    if (row.status === "streaming") {
      history.ignored.streaming += 1;
      continue;
    }
    if (!hasContent(row)) {
      history.ignored.empty += 1;
      continue;
    }
    const mapped = mapCoachMessage(row);
    history.legacyIds.push(row.id);
    if (mapped.clipped) history.clipped.push(row.id);
    if (mapped.plainText)
      history.plainText.push({ key: row.id, reason: mapped.plainText });
    if (row.role === "user") {
      open = { prompt: mapped.message };
      history.exchanges.push(open);
    } else if (open && !open.reply) {
      open.reply = mapped.message;
    } else {
      open = { reply: mapped.message };
      history.exchanges.push(open);
    }
  }
  return history;
}

export function exchangeKey(exchange: LegacyChatExchange): string {
  return exchange.prompt?.legacyId ?? exchange.reply?.legacyId ?? "";
}
