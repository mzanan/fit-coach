import { z } from "zod";
import {
  COACH_READ_TOOLS,
  COACH_WRITE_TOOLS,
  type CoachToolName,
  isCoachWriteTool,
  MEMORY_TOOL,
} from "@/lib/ai/coachToolSpecs";

export const MCP_RECEIPT_PREFIX = "mcp:";

export const MCP_IDEMPOTENCY_KEY_MAX = 150;

export const MCP_TOOL_NAMES: readonly CoachToolName[] = [
  ...COACH_READ_TOOLS,
  ...COACH_WRITE_TOOLS,
];

export type McpToolRoute = "read" | "write";

export function mcpToolRoute(name: CoachToolName): McpToolRoute {
  return name === MEMORY_TOOL || isCoachWriteTool(name) ? "write" : "read";
}

export function mcpReceiptKey(day: string, idempotencyKey: string): string {
  return `${MCP_RECEIPT_PREFIX}${day}:${idempotencyKey}`;
}

const idempotencyKeyField = z
  .string()
  .min(1)
  .max(MCP_IDEMPOTENCY_KEY_MAX)
  .optional()
  .describe(
    "Optional. A key unique to this write (for example md:2026-09-23:lunch:1). Repeating a call with the same key on the same day returns the first result instead of writing twice; use a new key for new or corrected data.",
  );

export function withIdempotencyKey(schema: z.ZodType): z.ZodType {
  return schema instanceof z.ZodObject
    ? schema.extend({ idempotency_key: idempotencyKeyField })
    : schema;
}

export function splitIdempotencyKey(input: unknown): {
  idempotencyKey?: string;
  rest: Record<string, unknown>;
} {
  if (!input || typeof input !== "object") return { rest: {} };
  const { idempotency_key: key, ...rest } = input as Record<string, unknown>;
  return {
    idempotencyKey: typeof key === "string" ? key : undefined,
    rest,
  };
}

export function toolTextContent(result: unknown) {
  const text =
    result === undefined || result === null
      ? "{}"
      : typeof result === "string"
        ? result
        : JSON.stringify(result);
  return { content: [{ type: "text" as const, text }] };
}

export function toolError(message: string) {
  return { ...toolTextContent({ error: message }), isError: true };
}
