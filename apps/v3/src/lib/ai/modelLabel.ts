import type { AiSetupView } from "@/types/aiSetup";

export function activeModelSummary(
  setup: AiSetupView | undefined,
): string | undefined {
  if (setup === undefined) return undefined;
  if (!setup.active) return "Not configured";
  return setup.active.model.split("/").pop() ?? setup.active.model;
}
