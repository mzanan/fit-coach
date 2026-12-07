export const TARGETS_NOT_SET_MODEL_LINE =
  "Targets: NOT SET. The user has not defined daily targets yet. Do not assume any numbers; help them set targets with set_targets (protein, fat floor/min/max, carbs gym/rest, calories gym/rest) before giving any adherence verdict.";

export const TARGETS_NOT_SET_USER_LINE =
  "Targets: not set yet. Set them in Settings > Targets.";

export function userFacingSnapshotLine(line: string): string {
  return line === TARGETS_NOT_SET_MODEL_LINE ? TARGETS_NOT_SET_USER_LINE : line;
}
