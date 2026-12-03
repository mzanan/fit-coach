import { describe, expect, it } from "vitest";

import { persistedToolLog, toolLogEntry, toolLogText } from "@/lib/ai/toolLog";

describe("tool log", () => {
  const memory = toolLogEntry(
    "memory",
    { command: "delete", path: "/memories/health.md", text: "private note" },
    { ok: true },
  );
  const today = toolLogEntry("get_today", {}, "x".repeat(1000));

  it("formats name, input and output", () => {
    expect(memory).toEqual({
      name: "memory",
      text: 'memory({"command":"delete","path":"/memories/health.md","text":"private note"}) -> {"ok":true}',
    });
  });

  it("caps the output", () => {
    expect(today.text.length).toBe("get_today({}) -> ".length + 400);
  });

  it("joins the entries for the model", () => {
    expect(toolLogText([memory, today])).toBe(`${memory.text}\n${today.text}`);
  });

  it("persists only tool names in production", () => {
    expect(persistedToolLog([memory, today], { production: true })).toEqual(["memory", "get_today"]);
    expect(persistedToolLog([memory], { production: false })).toEqual([memory.text]);
  });
});
