export interface JournaledCall {
  toolCallId: string;
  toolName: string;
  input: string;
  output: string;
  inThread?: boolean;
}

interface ContextMessage {
  role: string;
  content: unknown;
}

function parsed(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function hasToolCall(
  messages: readonly ContextMessage[],
  toolCallId: string,
): boolean {
  return messages.some(
    (message) =>
      message.role === "assistant" &&
      Array.isArray(message.content) &&
      message.content.some(
        (part: { type?: string; toolCallId?: string }) =>
          part.type === "tool-call" && part.toolCallId === toolCallId,
      ),
  );
}

function toolCallMessage(calls: JournaledCall[]) {
  return {
    role: "assistant" as const,
    content: calls.map((call) => ({
      type: "tool-call" as const,
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: parsed(call.input),
    })),
  };
}

function toolResultMessage(calls: JournaledCall[]) {
  return {
    role: "tool" as const,
    content: calls.map((call) => ({
      type: "tool-result" as const,
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      output: { type: "json" as const, value: parsed(call.output) as never },
    })),
  };
}

export function recoveredStepMessages(calls: JournaledCall[]) {
  const approved = calls.filter((call) => call.inThread);
  const fresh = calls.filter((call) => !call.inThread);
  return [
    ...(approved.length ? [toolResultMessage(approved)] : []),
    ...(fresh.length ? [toolCallMessage(fresh), toolResultMessage(fresh)] : []),
  ];
}
