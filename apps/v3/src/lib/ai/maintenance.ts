import "server-only";

import { pruneAiEvents } from "@/lib/data/aiEvents";
import { applyDuePlansForUser } from "@/lib/data/plans";
import { listUserIds } from "@/lib/data/users";
import { pruneWriteHistory } from "@/lib/data/writeLedger";
import { WRITE_HISTORY_DAYS } from "@/lib/constants";
import { runAsUser } from "@/lib/db/context";

export async function pruneEvents(userId: string): Promise<{ deleted: number }> {
  return pruneAiEvents(userId);
}

export interface UserMaintenance {
  events: number;
  plan: boolean;
  history: number;
}

export async function maintainUser(userId: string): Promise<UserMaintenance> {
  const events = await pruneEvents(userId);
  const plan = await applyDuePlansForUser(userId);
  const history = await pruneWriteHistory(userId, WRITE_HISTORY_DAYS);
  return { events: events.deleted, plan, history };
}

export async function runMaintenanceForUser(userId: string): Promise<UserMaintenance> {
  return runAsUser(userId, "cron", () => maintainUser(userId));
}

export async function runMaintenanceForAllUsers() {
  const users = await listUserIds();
  const totals = { users: users.length, events: 0, plans: 0, history: 0, failed: 0 };
  for (const userId of users) {
    try {
      const done = await runMaintenanceForUser(userId);
      if (done.plan) totals.plans += 1;
      totals.history += done.history;
      totals.events += done.events;
    } catch (error) {
      totals.failed += 1;
      console.error("maintenance: user run failed", userId, error instanceof Error ? error.message : error);
    }
  }
  return totals;
}
