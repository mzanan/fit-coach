import type { ModelMessage } from "ai";

import type { MemoryWrite } from "@/lib/ai/coachReceipts";
import type { WriteOutput } from "@/types/writeOutput";
import { CATALOG_SEARCH_TOOL, WRITE_TOOLS } from "@/lib/constants";

export const COACH_CONTEXT_TURNS = 12;

const WRITE_TOOL_NAMES: ReadonlySet<string> = new Set([
  ...WRITE_TOOLS,
  "memory",
  "set_current_location",
]);

export interface StoredMessage {
  message?: { role: string; content: unknown };
}

interface Part {
  type: string;
  [key: string]: unknown;
}

function partsOf(stored: StoredMessage): Part[] {
  const content = stored.message?.content;
  return Array.isArray(content) ? (content as Part[]) : [];
}

function outputValue(part: Part): unknown {
  const output = part.output as { type?: string; value?: unknown } | undefined;
  if (output && typeof output === "object" && "value" in output) {
    if (output.type === "json" || output.type === "text") return output.value;
    return undefined;
  }
  return part.result;
}

export interface PendingApprovalCall {
  approvalId: string;
  toolCallId: string;
  toolName: string;
  input: unknown;
}

export function pendingApprovalCalls(
  messages: StoredMessage[],
): PendingApprovalCall[] {
  const calls = new Map<string, { toolName: string; input: unknown }>();
  const answered = new Set<string>();
  const requested: { approvalId: string; toolCallId: string }[] = [];
  for (const stored of messages) {
    for (const part of partsOf(stored)) {
      if (part.type === "tool-call") {
        calls.set(String(part.toolCallId), {
          toolName: String(part.toolName),
          input: part.input ?? part.args,
        });
      } else if (part.type === "tool-approval-request") {
        requested.push({
          approvalId: String(part.approvalId),
          toolCallId: String(part.toolCallId),
        });
      } else if (part.type === "tool-approval-response") {
        answered.add(String(part.approvalId));
      }
    }
  }
  return requested.flatMap((request) => {
    const call = calls.get(request.toolCallId);
    if (!call || answered.has(request.approvalId)) return [];
    return [{ ...request, ...call }];
  });
}

export interface TurnWrites {
  outputs: WriteOutput[];
  memory: MemoryWrite[];
  attempted: boolean;
  searchedCatalog: boolean;
}

export function turnWrites(messages: StoredMessage[]): TurnWrites {
  const outputs: WriteOutput[] = [];
  const memory: MemoryWrite[] = [];
  let attempted = false;
  let searchedCatalog = false;
  for (const stored of messages) {
    for (const part of partsOf(stored)) {
      const toolName = String(part.toolName ?? "");
      if (part.type === "tool-call") {
        if (toolName === CATALOG_SEARCH_TOOL) searchedCatalog = true;
        if (WRITE_TOOLS.includes(toolName)) attempted = true;
        continue;
      }
      if (part.type !== "tool-result") continue;
      const value = outputValue(part) as Record<string, unknown> | undefined;
      if (!value || typeof value !== "object") continue;
      if (toolName === "memory") {
        const write = value.write as
          { receipt: string; learned?: string } | undefined;
        if (write) memory.push({ kind: "memory", ...write });
        continue;
      }
      if (toolName === "set_current_location") {
        if (value.saved === true) {
          memory.push({
            kind: "location",
            location: (value.current_location as string | null) ?? null,
          });
        }
        continue;
      }
      if (!WRITE_TOOLS.includes(toolName)) continue;
      outputs.push({
        toolCallId: String(part.toolCallId),
        toolName,
        logged: value.logged === true,
        error: typeof value.error === "string" ? value.error : undefined,
        output: value,
      });
    }
  }
  return { outputs, memory, attempted, searchedCatalog };
}

export function finalAnswerText(messages: StoredMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i].message;
    if (message?.role !== "assistant") continue;
    if (typeof message.content === "string") return message.content;
    const text = partsOf(messages[i])
      .filter((part) => part.type === "text")
      .map((part) => String(part.text ?? ""))
      .join("");
    if (text.trim()) return text;
  }
  return "";
}

function isReadToolPart(part: Part): boolean {
  return (
    (part.type === "tool-call" || part.type === "tool-result") &&
    !WRITE_TOOL_NAMES.has(String(part.toolName))
  );
}

function withoutReadTools(message: ModelMessage): ModelMessage | null {
  if (typeof message.content === "string") return message;
  const content = (message.content as Part[]).filter(
    (part) => !isReadToolPart(part),
  );
  if (!content.length) return null;
  return { ...message, content } as ModelMessage;
}

function splitTurns(messages: ModelMessage[]): ModelMessage[][] {
  const turns: ModelMessage[][] = [];
  for (const message of messages) {
    if (message.role === "user" || !turns.length) turns.push([message]);
    else turns[turns.length - 1].push(message);
  }
  return turns;
}

export function trimCoachHistory(
  recent: ModelMessage[],
  keepLastTurnWhole: boolean,
  maxTurns = COACH_CONTEXT_TURNS,
): ModelMessage[] {
  const turns = splitTurns(recent).slice(-maxTurns);
  return turns.flatMap((turn, index) =>
    keepLastTurnWhole && index === turns.length - 1
      ? turn
      : turn.flatMap((message) => {
          const kept = withoutReadTools(message);
          return kept ? [kept] : [];
        }),
  );
}
