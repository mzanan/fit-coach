declare global {
  interface ImportMeta {
    glob(patterns: string | string[]): Record<string, () => Promise<unknown>>;
  }
}

export const modules = import.meta.glob(["./**/*.*s", "!./**/*.*.*s"]);
