import "server-only";

import { z } from "zod";

import { maintainUser } from "@/lib/ai/maintenance";
import { runLedgered } from "@/lib/ledger/runLedgered";

export const maintenanceJobInput = z.object({
  userId: z.string().min(1).max(128),
  runDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
});

export type MaintenanceJobInput = z.infer<typeof maintenanceJobInput>;

export function maintenanceJobKey(runDate: string): string {
  return `job:maintenance:${runDate}`;
}

export async function runMaintenanceJob({ userId, runDate }: MaintenanceJobInput) {
  const outcome = await runLedgered(
    {
      userId,
      source: "cron",
      tool: "maintenance",
      input: { run_date: runDate },
      idempotencyKey: maintenanceJobKey(runDate),
    },
    () => maintainUser(userId),
  );
  return outcome.replayed ? { replayed: true } : { replayed: false, ...outcome.result };
}
