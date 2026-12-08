export type ReplyQueueName = "convex" | "valkey";

export type ReplyQueueSetting = ReplyQueueName | "alternate";

export function nextReplyQueue(
  setting: ReplyQueueSetting,
  last: ReplyQueueName | null,
): ReplyQueueName {
  if (setting !== "alternate") return setting;
  return last === "convex" ? "valkey" : "convex";
}

export interface JobLiveness {
  state: string;
  createdAt: number;
  queuedAt?: number;
  claimedAt?: number;
  heartbeatAt?: number;
}

export function jobAlive(
  job: JobLiveness,
  now: number,
  limits: { queueGraceMs: number; heartbeatDeadMs: number },
): boolean {
  if (job.state === "new") return now - job.createdAt < limits.queueGraceMs;
  if (job.state === "queued") {
    return now - (job.queuedAt ?? job.createdAt) < limits.heartbeatDeadMs;
  }
  if (job.state === "claimed") {
    const beat = job.heartbeatAt ?? job.claimedAt ?? job.createdAt;
    return now - beat < limits.heartbeatDeadMs;
  }
  return false;
}

export function isDuplicateDelivery(
  job: { state: string; entryId?: string; heartbeatAt?: number },
  entryId: string,
  now: number,
  reclaimIdleMs: number,
): boolean {
  return (
    job.state === "claimed" &&
    job.entryId !== entryId &&
    now - (job.heartbeatAt ?? 0) < reclaimIdleMs
  );
}
