import { memoryIndexText } from "@/lib/memory/memoryIndex";
import {
  isInsideFolder,
  isMemoryIndex,
  isMemoryRoot,
  normalizeMemoryPath,
} from "@/lib/memory/memoryPath";
import {
  addedLines,
  entryText,
  folderListing,
  insertAtLine,
  replaceOnce,
  sizeError,
  viewFileText,
  type TextEdit,
} from "@/lib/memory/memoryText";
import type { MemoryCommandInput } from "@/lib/history/memorySchemas";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { liveOnly, softDelete } from "./tombstones";
import type { UserMutationCtx } from "./writeContext";

export interface MemoryWriteNote {
  kind: "memory";
  receipt: string;
  learned?: string;
}

export type MemoryResult =
  { result: string; write?: MemoryWriteNote } | { error: string };

export interface MemoryFileView {
  path: string;
  content: string;
}

const INDEX_READ_ONLY =
  "Error: /memories/MEMORY.md is the index the app builds; it is read-only.";

function fail(error: string): MemoryResult {
  return { error };
}

function missing(name: string): MemoryResult {
  return fail(`Error: ${name} is required for this command.`);
}

function noteOf(receipt: string, learned?: string): MemoryWriteNote {
  return learned === undefined
    ? { kind: "memory", receipt }
    : { kind: "memory", receipt, learned };
}

function pathOf(
  raw: string | undefined,
  name = "path",
): { path: string } | MemoryResult {
  if (raw === undefined) return missing(name);
  const normalized = normalizeMemoryPath(raw);
  return normalized.ok ? { path: normalized.path } : fail(normalized.error);
}

export async function listMemoryFiles(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"memoryFiles">[]> {
  return liveOnly(
    await ctx.db
      .query("memoryFiles")
      .withIndex("by_user_path", (q) => q.eq("userId", userId))
      .collect(),
  );
}

async function fileAt(
  ctx: QueryCtx,
  userId: Id<"users">,
  path: string,
): Promise<Doc<"memoryFiles"> | null> {
  const [file] = liveOnly(
    await ctx.db
      .query("memoryFiles")
      .withIndex("by_user_path", (q) => q.eq("userId", userId).eq("path", path))
      .collect(),
  );
  return file ?? null;
}

async function filesUnder(
  ctx: QueryCtx,
  userId: Id<"users">,
  folder: string,
): Promise<Doc<"memoryFiles">[]> {
  const prefix = `${folder}/`;
  return liveOnly(
    await ctx.db
      .query("memoryFiles")
      .withIndex("by_user_path", (q) =>
        q.eq("userId", userId).gte("path", prefix).lt("path", `${prefix}￿`),
      )
      .collect(),
  );
}

async function view(
  ctx: UserMutationCtx,
  path: string,
  range?: number[],
): Promise<MemoryResult> {
  const files = await listMemoryFiles(ctx, ctx.user._id);
  if (isMemoryIndex(path)) return { result: memoryIndexText(files) };
  const file = files.find((candidate) => candidate.path === path);
  if (file) {
    const shown = viewFileText(path, file.content, range);
    return shown.ok ? { result: shown.content } : fail(shown.error);
  }
  if (
    isMemoryRoot(path) ||
    files.some((candidate) => isInsideFolder(candidate.path, path))
  ) {
    return { result: folderListing(path, files) };
  }
  return fail(`Error: The path ${path} does not exist`);
}

async function create(
  ctx: UserMutationCtx,
  path: string,
  text: string,
): Promise<MemoryResult> {
  if (isMemoryIndex(path)) return fail(INDEX_READ_ONLY);
  if (
    isMemoryRoot(path) ||
    (await filesUnder(ctx, ctx.user._id, path)).length > 0
  ) {
    return fail(`Error: ${path} is a directory`);
  }
  const tooLarge = sizeError(path, text);
  if (tooLarge) return fail(tooLarge);
  if (await fileAt(ctx, ctx.user._id, path)) {
    return fail(
      `Error: File ${path} already exists. View it and edit it with str_replace or insert.`,
    );
  }
  const now = Date.now();
  await ctx.db.insert("memoryFiles", {
    userId: ctx.user._id,
    path,
    content: text,
    createdAt: now,
    updatedAt: now,
  });
  return {
    result: `File created successfully at: ${path}`,
    write: noteOf(`Memory file created: ${path}.`, entryText(text)),
  };
}

async function editFile(
  ctx: UserMutationCtx,
  path: string,
  edit: (content: string) => TextEdit,
): Promise<MemoryResult> {
  if (isMemoryIndex(path)) return fail(INDEX_READ_ONLY);
  const file = await fileAt(ctx, ctx.user._id, path);
  if (!file) return fail(`Error: The path ${path} does not exist`);
  const edited = edit(file.content);
  if (!edited.ok) return fail(edited.error);
  const tooLarge = sizeError(path, edited.content);
  if (tooLarge) return fail(tooLarge);
  await ctx.db.patch("memoryFiles", file._id, {
    content: edited.content,
    updatedAt: Date.now(),
  });
  return {
    result: `The file ${path} has been edited.`,
    write: noteOf(
      `Memory updated: ${path}.`,
      entryText(addedLines(file.content, edited.content)),
    ),
  };
}

async function remove(
  ctx: UserMutationCtx,
  path: string,
): Promise<MemoryResult> {
  if (isMemoryRoot(path))
    return fail("Error: The memory root cannot be deleted.");
  if (isMemoryIndex(path)) return fail(INDEX_READ_ONLY);
  const file = await fileAt(ctx, ctx.user._id, path);
  const targets = [
    ...(file ? [file] : []),
    ...(await filesUnder(ctx, ctx.user._id, path)),
  ];
  if (!targets.length) return fail(`Error: The path ${path} does not exist`);
  for (const target of targets) {
    await softDelete(ctx, "memoryFiles", target._id);
  }
  return {
    result: `Successfully deleted ${path}`,
    write: noteOf(`Memory deleted: ${path}.`),
  };
}

async function rename(
  ctx: UserMutationCtx,
  from: string,
  to: string,
): Promise<MemoryResult> {
  if (isMemoryRoot(from) || isMemoryRoot(to)) {
    return fail("Error: The memory root cannot be renamed.");
  }
  if (isMemoryIndex(from) || isMemoryIndex(to)) return fail(INDEX_READ_ONLY);
  if (from === to || isInsideFolder(to, from)) {
    return fail(`Error: Cannot move ${from} into ${to}`);
  }
  const files = await listMemoryFiles(ctx, ctx.user._id);
  if (files.some((file) => file.path === to || isInsideFolder(file.path, to))) {
    return fail(`Error: The destination ${to} already exists`);
  }
  const moving = files.filter(
    (file) => file.path === from || isInsideFolder(file.path, from),
  );
  if (!moving.length) return fail(`Error: The path ${from} does not exist`);
  const now = Date.now();
  for (const file of moving) {
    await ctx.db.patch("memoryFiles", file._id, {
      path: `${to}${file.path.slice(from.length)}`,
      updatedAt: now,
    });
  }
  return {
    result: `Successfully renamed ${from} to ${to}`,
    write: noteOf(`Memory moved: ${from} to ${to}.`),
  };
}

export async function runMemoryCommand(
  ctx: UserMutationCtx,
  input: MemoryCommandInput,
): Promise<MemoryResult> {
  if (input.command === "rename") {
    const from = pathOf(input.old_path, "old_path");
    if (!("path" in from)) return from;
    const to = pathOf(input.new_path, "new_path");
    if (!("path" in to)) return to;
    return rename(ctx, from.path, to.path);
  }
  const target = pathOf(input.path);
  if (!("path" in target)) return target;
  const { path } = target;
  switch (input.command) {
    case "view":
      return view(ctx, path, input.view_range);
    case "create":
      if (input.file_text === undefined) return missing("file_text");
      return create(ctx, path, input.file_text);
    case "str_replace": {
      if (input.old_str === undefined) return missing("old_str");
      const oldStr = input.old_str;
      const newStr = input.new_str ?? "";
      return editFile(ctx, path, (content) =>
        replaceOnce(path, content, oldStr, newStr),
      );
    }
    case "insert": {
      if (input.insert_line === undefined) return missing("insert_line");
      if (input.insert_text === undefined) return missing("insert_text");
      const line = input.insert_line;
      const text = input.insert_text;
      return editFile(ctx, path, (content) =>
        insertAtLine(content, line, text),
      );
    }
    case "delete":
      return remove(ctx, path);
  }
}
