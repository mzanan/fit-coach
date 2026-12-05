export type MessagePart = Record<string, unknown>;

export function contentParts(message: { content: unknown }): MessagePart[] {
  return Array.isArray(message.content)
    ? message.content.filter(
        (part): part is MessagePart =>
          Boolean(part) && typeof part === "object",
      )
    : [];
}
