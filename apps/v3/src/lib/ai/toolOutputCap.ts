export const TOOL_OUTPUT_MAX_BYTES = 256 * 1024;

export function capToolOutput(value: unknown): unknown {
  const bytes = new TextEncoder().encode(JSON.stringify(value) ?? "").length;
  if (bytes <= TOOL_OUTPUT_MAX_BYTES) return value;
  return {
    error: `The result was too large to read (${bytes} bytes). Ask for a narrower range or fewer items.`,
  };
}

export const TOOL_FAILURE = {
  error: "The app data is temporarily unavailable. Tell the user to try again.",
};

export function memoryOutputText(output: unknown): string {
  const result = output as { result?: string; error?: string } | null;
  return result?.error ?? result?.result ?? JSON.stringify(output);
}
