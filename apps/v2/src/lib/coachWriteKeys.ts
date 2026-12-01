export const COACH_KEY_PREFIX = "coach:";

export function coachRunKeyPrefix(runId: string): string {
  return `${COACH_KEY_PREFIX}${runId}:`;
}

export function coachWriteKey(runId: string, toolCallId: string): string {
  return `${coachRunKeyPrefix(runId)}${toolCallId}`;
}

export function runIdOfKey(key: string | null): string | null {
  if (!key?.startsWith(COACH_KEY_PREFIX)) return null;
  const rest = key.slice(COACH_KEY_PREFIX.length);
  const end = rest.indexOf(":");
  return end > 0 ? rest.slice(0, end) : null;
}

export const UNDO_KEY_PREFIX = "undo:";

export function undoKey(runId: string): string {
  return `${UNDO_KEY_PREFIX}${runId}`;
}
