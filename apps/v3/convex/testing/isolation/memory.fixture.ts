import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { IsolationCases } from "../isolation.fixture";

const create = {
  command: "create" as const,
  path: "/memories/diet.md",
  file_text: "secret",
};

export const isolationCases: IsolationCases = {
  "memory:run": async ({ asA, asB }) => {
    await asA.mutation(api.memory.run, create);
    expect(
      await asB.mutation(api.memory.run, {
        command: "view",
        path: "/memories/diet.md",
      }),
    ).toEqual({
      error: "Error: The path /memories/diet.md does not exist",
    });
    expect(
      await asB.mutation(api.memory.run, {
        command: "delete",
        path: "/memories/diet.md",
      }),
    ).toMatchObject({
      error: expect.stringContaining("does not exist"),
    });
    expect(await asA.query(api.memory.list, {})).toHaveLength(1);
  },
  "memory:list": async ({ asA, asB }) => {
    await asA.mutation(api.memory.run, create);
    expect(await asB.query(api.memory.list, {})).toEqual([]);
  },
};
