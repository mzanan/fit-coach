import { ConvexError } from "convex/values";
import type { z } from "zod";

export function parseInput<S extends z.ZodType>(
  schema: S,
  value: unknown,
  label?: string,
): z.output<S> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const message = issue?.message ?? "Invalid input";
  if (label) throw new ConvexError(`Invalid ${label}: ${message}`);
  const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
  throw new ConvexError(`${where}${message}`);
}
