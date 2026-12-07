import { ConvexError, v } from "convex/values";
import { MEMORY_COMMANDS } from "@/lib/constants";
import { memoryCommandInput } from "@/lib/history/memorySchemas";
import { userMutation, userQuery, userWrite } from "./functions";
import {
  listMemoryFiles,
  runMemoryCommand,
  type MemoryFileView,
  type MemoryResult,
} from "./model/memory";
import { writeOnce } from "./model/receipts";

const memoryCommand = v.union(
  ...MEMORY_COMMANDS.map((command) => v.literal(command)),
);

export const list = userQuery({
  args: {},
  handler: async (ctx): Promise<MemoryFileView[]> =>
    (await listMemoryFiles(ctx, ctx.user._id)).map((file) => ({
      path: file.path,
      content: file.content,
    })),
});

export const runWrite = userWrite({
  args: {
    command: memoryCommand,
    path: v.optional(v.string()),
    view_range: v.optional(v.array(v.number())),
    file_text: v.optional(v.string()),
    old_str: v.optional(v.string()),
    new_str: v.optional(v.string()),
    insert_line: v.optional(v.number()),
    insert_text: v.optional(v.string()),
    old_path: v.optional(v.string()),
    new_path: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (ctx, { idempotencyKey, ...raw }): Promise<MemoryResult> => {
    const parsed = memoryCommandInput.safeParse(raw);
    if (!parsed.success) {
      throw new ConvexError(`Invalid memory command: ${parsed.error.message}`);
    }
    const input = parsed.data;
    if (input.command === "view") return runMemoryCommand(ctx, input);
    return writeOnce(
      ctx,
      { idempotencyKey, tool: "memory", input },
      () => runMemoryCommand(ctx, input),
      (result) => "error" in result,
    );
  },
});

export const run = userMutation(runWrite);
