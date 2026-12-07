export interface ImportFileStatus {
  name: string;
  status: "processing" | "done" | "error";
  chunkIndex: number;
  chunkTotal: number;
  error: string | null;
  createdAt: number;
  startedAt: number;
  updatedAt: number;
}

export type ImportRunFileState =
  "pending" | "processing" | "done" | "error" | "cancelled";

export interface ImportSourceDraft {
  name: string;
  text: string;
}

export const PASTED_SOURCE_NAME = "Pasted text";

export const QUIET_WARNING_S = 90;

export const IMPORT_CANCELLED = "The run was cancelled.";

export const IMPORT_STOPPED =
  "The import stopped on the server. Start it again.";

export function messageOf(failed: unknown, fallback: string): string {
  return failed instanceof Error ? failed.message : fallback;
}

export function estimateRemainingMinutes(
  file: ImportFileStatus,
): number | null {
  if (file.status !== "processing" || file.chunkIndex === 0) return null;
  const elapsedMs = file.updatedAt - file.startedAt;
  const remaining = file.chunkTotal - file.chunkIndex;
  if (remaining <= 0 || elapsedMs <= 0) return null;
  const msPerChunk = elapsedMs / file.chunkIndex;
  return Math.max(1, Math.ceil((msPerChunk * remaining) / 60_000));
}

export function uniqueSourceNames<T extends ImportSourceDraft>(
  sources: T[],
): T[] {
  const seen = new Map<string, number>();
  return sources.map((source) => {
    const count = (seen.get(source.name) ?? 0) + 1;
    seen.set(source.name, count);
    return count === 1
      ? source
      : { ...source, name: `${source.name} (${count})` };
  });
}

export function importProgressLabel(
  runFiles: { name: string; status: ImportRunFileState }[],
  files: ImportFileStatus[],
): string {
  const position = runFiles.findIndex((file) => file.status === "processing");
  if (position === -1) return "Starting";
  const name = runFiles[position].name;
  const status = files.find((file) => file.name === name);
  const label = `${name} (${position + 1} of ${runFiles.length})`;
  if (!status || !status.chunkTotal) return label;
  const part = Math.min(status.chunkIndex + 1, status.chunkTotal);
  return `${label}, part ${part} of ${status.chunkTotal}`;
}
