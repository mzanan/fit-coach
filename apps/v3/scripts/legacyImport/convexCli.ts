import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface ConvexTarget {
  prod: boolean;
}

export type ConvexCall = <T>(
  fn: string,
  args: Record<string, unknown>,
) => Promise<T>;

export interface ConvexPage<T> {
  page: T[];
  isDone: boolean;
  continueCursor: string;
}

export async function convexRows<T>(
  call: ConvexCall,
  args: { userId: string; table: string; fields?: string[] },
  numItems = 500,
): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  for (;;) {
    const result: ConvexPage<T> = await call<ConvexPage<T>>("rowsPage", {
      ...args,
      paginationOpts: { numItems, cursor },
    });
    rows.push(...result.page);
    if (result.isDone) return rows;
    cursor = result.continueCursor;
  }
}

export function convexCaller({ prod }: ConvexTarget): ConvexCall {
  return async <T>(fn: string, args: Record<string, unknown>) => {
    const argv = [
      "convex",
      "run",
      `legacyImport:${fn}`,
      JSON.stringify(args),
      "--typecheck",
      "disable",
      "--codegen",
      "disable",
      ...(prod ? ["--prod"] : []),
    ];
    try {
      const { stdout } = await run("npx", argv, {
        maxBuffer: 256 * 1024 * 1024,
        env: { ...process.env, FORCE_COLOR: "0" },
      });
      const text = stdout.trim();
      return (text ? JSON.parse(text) : null) as T;
    } catch (error) {
      const stderr =
        error && typeof error === "object" && "stderr" in error
          ? String(error.stderr).trim()
          : "";
      throw new Error(
        `convex run legacyImport:${fn} failed${stderr ? `: ${stderr}` : ""}`,
        { cause: error },
      );
    }
  };
}
