declare global {
  interface ImportMeta {
    glob(patterns: string | string[]): Record<string, () => Promise<unknown>>;
    glob<T>(
      patterns: string | string[],
      options: { eager: true },
    ): Record<string, T>;
  }
}

export const modules = import.meta.glob(["./**/*.*s", "!./**/*.*.*s"]);
