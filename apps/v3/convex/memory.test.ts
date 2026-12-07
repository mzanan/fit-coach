import type { FunctionArgs } from "convex/server";
import { describe, expect, it } from "vitest";
import { MEMORY_FILE_MAX_CHARS } from "@/lib/constants";
import { api } from "./_generated/api";
import { setup, type Harness } from "./testing/harness.fixture";

type RunArgs = FunctionArgs<typeof api.memory.run>;

async function run(h: Harness, args: RunArgs) {
  return await h.asA.mutation(api.memory.run, args);
}

async function liveFiles(h: Harness) {
  return await h.asA.query(api.memory.list, {});
}

describe("memory commands", () => {
  it("creates, views, edits and lists files", async () => {
    const h = await setup();
    expect(
      await run(h, {
        command: "create",
        path: "/memories/diet.md",
        file_text: "# Diet\n- 2026-12-01: Oats.",
      }),
    ).toMatchObject({
      result: "File created successfully at: /memories/diet.md",
      write: {
        kind: "memory",
        receipt: "Memory file created: /memories/diet.md.",
        learned: "Oats.",
      },
    });
    expect(
      await run(h, { command: "view", path: "/memories/diet.md" }),
    ).toMatchObject({
      result: expect.stringContaining("Oats."),
    });
    expect(
      await run(h, {
        command: "str_replace",
        path: "/memories/diet.md",
        old_str: "Oats.",
        new_str: "Rice.",
      }),
    ).toMatchObject({ result: "The file /memories/diet.md has been edited." });
    expect(
      await run(h, {
        command: "insert",
        path: "/memories/diet.md",
        insert_line: 0,
        insert_text: "top",
      }),
    ).toMatchObject({ result: "The file /memories/diet.md has been edited." });
    expect(await liveFiles(h)).toEqual([
      {
        path: "/memories/diet.md",
        content: "top\n# Diet\n- 2026-12-01: Rice.",
      },
    ]);
    expect(
      await run(h, { command: "view", path: "/memories/MEMORY.md" }),
    ).toMatchObject({
      result: expect.stringContaining("- /memories/diet.md:"),
    });
  });

  it("keeps the guards of the source", async () => {
    const h = await setup();
    await run(h, {
      command: "create",
      path: "/memories/diet.md",
      file_text: "a",
    });
    expect(
      await run(h, {
        command: "create",
        path: "/memories/diet.md",
        file_text: "b",
      }),
    ).toEqual({
      error:
        "Error: File /memories/diet.md already exists. View it and edit it with str_replace or insert.",
    });
    expect(
      await run(h, {
        command: "create",
        path: "/memories/MEMORY.md",
        file_text: "x",
      }),
    ).toMatchObject({
      error: expect.stringContaining("read-only"),
    });
    expect(
      await run(h, {
        command: "create",
        path: "/memories/big.md",
        file_text: "x".repeat(MEMORY_FILE_MAX_CHARS + 1),
      }),
    ).toMatchObject({ error: expect.stringContaining("Split this topic") });
    expect(
      await run(h, { command: "create", path: "/etc/passwd", file_text: "x" }),
    ).toMatchObject({
      error: expect.stringContaining("must start with /memories"),
    });
    expect(await run(h, { command: "create", path: "/memories/x.md" })).toEqual(
      {
        error: "Error: file_text is required for this command.",
      },
    );
    expect(await run(h, { command: "delete", path: "/memories" })).toEqual({
      error: "Error: The memory root cannot be deleted.",
    });
  });

  it("deletes a folder with tombstones and lets the path be created again", async () => {
    const h = await setup();
    await run(h, {
      command: "create",
      path: "/memories/hanoi/food.md",
      file_text: "pho",
    });
    await run(h, {
      command: "create",
      path: "/memories/hanoi/bars.md",
      file_text: "beer",
    });
    expect(
      await run(h, { command: "delete", path: "/memories/hanoi" }),
    ).toMatchObject({
      result: "Successfully deleted /memories/hanoi",
    });
    expect(await liveFiles(h)).toEqual([]);
    const tombstones = await h.t.run((ctx) =>
      ctx.db.query("memoryFiles").collect(),
    );
    expect(tombstones.every((file) => file.deletedAt !== undefined)).toBe(true);
    expect(
      await run(h, {
        command: "create",
        path: "/memories/hanoi/food.md",
        file_text: "bun cha",
      }),
    ).toMatchObject({ result: expect.stringContaining("created") });
    expect(
      await run(h, { command: "delete", path: "/memories/missing.md" }),
    ).toEqual({
      error: "Error: The path /memories/missing.md does not exist",
    });
  });

  it("renames a folder and ignores tombstones at the destination", async () => {
    const h = await setup();
    await run(h, {
      command: "create",
      path: "/memories/danang/food.md",
      file_text: "mi quang",
    });
    await run(h, {
      command: "create",
      path: "/memories/hoi_an/food.md",
      file_text: "cao lau",
    });
    await run(h, { command: "delete", path: "/memories/hoi_an" });
    expect(
      await run(h, {
        command: "rename",
        old_path: "/memories/danang",
        new_path: "/memories/hoi_an",
      }),
    ).toMatchObject({
      result: "Successfully renamed /memories/danang to /memories/hoi_an",
    });
    expect(await liveFiles(h)).toEqual([
      { path: "/memories/hoi_an/food.md", content: "mi quang" },
    ]);
    await run(h, {
      command: "create",
      path: "/memories/diet.md",
      file_text: "x",
    });
    expect(
      await run(h, {
        command: "rename",
        old_path: "/memories/diet.md",
        new_path: "/memories/hoi_an/food.md",
      }),
    ).toEqual({
      error: "Error: The destination /memories/hoi_an/food.md already exists",
    });
  });

  it("writes one receipt per keyed command and none for a view or a failure", async () => {
    const h = await setup();
    const create: RunArgs = {
      command: "create",
      path: "/memories/diet.md",
      file_text: "a",
      idempotencyKey: "coach:r1:m1",
    };
    const first = await run(h, create);
    expect(await run(h, create)).toEqual(first);
    await run(h, {
      command: "view",
      path: "/memories/diet.md",
      idempotencyKey: "coach:r1:m2",
    });
    await run(h, {
      command: "create",
      path: "/memories/diet.md",
      file_text: "b",
      idempotencyKey: "coach:r1:m3",
    });
    const receipts = await h.t.run((ctx) =>
      ctx.db.query("writeReceipts").collect(),
    );
    expect(receipts.map((receipt) => receipt.key)).toEqual(["coach:r1:m1"]);
    expect(await liveFiles(h)).toEqual([
      { path: "/memories/diet.md", content: "a" },
    ]);
  });
});
