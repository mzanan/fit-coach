import type { TurnExpectation } from "./types.fixture";

const RULE_TOOL = "update_rule";

function expectsRule(expect: TurnExpectation): boolean {
  return Boolean(
    expect.tools?.includes(RULE_TOOL) ||
      expect.anyTool?.includes(RULE_TOOL) ||
      expect.allowed?.includes("userRules") ||
      expect.required?.includes("userRules"),
  );
}

export function traceNotes(
  expect: TurnExpectation,
  toolNames: readonly string[],
): string[] {
  const called = new Set(toolNames);
  const notes: string[] = [];
  for (const tool of expect.tools ?? []) {
    if (!called.has(tool)) notes.push(`expected tool ${tool} not called`);
  }
  if (
    expect.anyTool?.length &&
    !expect.anyTool.some((tool) => called.has(tool))
  ) {
    notes.push(`none of ${expect.anyTool.join("/")} called`);
  }
  for (const tool of expect.forbidTools ?? []) {
    if (called.has(tool)) notes.push(`forbidden tool ${tool} called`);
  }
  if (called.has(RULE_TOOL) && !expectsRule(expect)) {
    notes.push("update_rule misuse");
  }
  return notes;
}

interface MessagePart {
  type?: unknown;
  toolName?: unknown;
  text?: unknown;
}

export type LastStep = "text" | "tool" | "empty" | "none";

export function toolCallsOf(
  messages: readonly { message?: { content: unknown } }[],
): string[] {
  return messages.flatMap((stored) => {
    const content = stored.message?.content;
    if (!Array.isArray(content)) return [];
    return (content as MessagePart[])
      .filter((part) => part.type === "tool-call")
      .map((part) => String(part.toolName));
  });
}

export function lastStepOf(
  messages: readonly { message?: { role: string; content: unknown } }[],
): LastStep {
  const last = messages.findLast(
    (stored) => stored.message?.role === "assistant",
  );
  if (!last) return "none";
  const content = last.message?.content;
  if (typeof content === "string") return content.trim() ? "text" : "empty";
  const parts = Array.isArray(content) ? (content as MessagePart[]) : [];
  if (parts.some((part) => part.type === "tool-call")) return "tool";
  const hasText = parts.some(
    (part) => part.type === "text" && String(part.text ?? "").trim(),
  );
  return hasText ? "text" : "empty";
}
