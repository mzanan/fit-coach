const OUTPUT_CHARS_MAX = 400;

export interface ToolLogEntry {
  name: string;
  text: string;
}

export function toolLogEntry(name: string, input: unknown, output: unknown): ToolLogEntry {
  return {
    name,
    text: `${name}(${JSON.stringify(input)}) -> ${JSON.stringify(output).slice(0, OUTPUT_CHARS_MAX)}`,
  };
}

export function toolLogText(entries: ToolLogEntry[]): string {
  return entries.map((entry) => entry.text).join("\n");
}

export function persistedToolLog(entries: ToolLogEntry[], opts: { production: boolean }): string[] {
  return entries.map((entry) => (opts.production ? entry.name : entry.text));
}
